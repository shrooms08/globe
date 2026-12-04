// The current globe data and per-country event lists, in memory, with a copy on disk so a restart starts
// instantly. With no disk copy yet, the committed public/ files are the seed.

import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { CountryFile, GlobeFile } from "../lib/globe-data.ts";
import { readUpstream, UPSTREAM } from "./upstream.ts";

export type StoreData = { globe: GlobeFile; countries: Record<string, CountryFile> };
/** How the last refresh ended. `error` is a short plain sentence; after a failure there are no events or countries. */
export type LastRefresh = {
  ok: boolean; finishedAt: string; pages: number; events: number | null; countries: number | null; rateLimited: number; error: string | null;
};
type Store = { data: StoreData | null; loading: Promise<StoreData> | null; refreshing: boolean; lastRefresh?: LastRefresh; upstreamAt?: number };
const UPSTREAM_TTL_MS = 60_000; // as often as an open page asks

// One store per process: Next.js bundles startup code and routes separately, so module state is not shared.
const shared = globalThis as typeof globalThis & { __globeStore?: Store };
const store = (shared.__globeStore ??= { data: null, loading: null, refreshing: false });

const root = () => path.resolve(/*turbopackIgnore: true*/ process.cwd());
export const dataDir = () => path.resolve(/*turbopackIgnore: true*/ root(), process.env.DATA_DIR || "data/live");
const readJson = async (file: string) => JSON.parse(await readFile(/*turbopackIgnore: true*/ file, "utf8"));

async function load(): Promise<StoreData> {
  const saved = path.join(dataDir(), "snapshot.json");
  try {
    const data = (await readJson(saved)) as StoreData;
    if (!data.globe?.countries?.length || !data.countries) throw new Error("snapshot is incomplete");
    console.log(`[store] loaded ${saved} (pulled ${data.globe.pulledAt})`);
    return data;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") console.error(`[store] ignoring ${saved}:`, err);
  }
  const pub = path.join(root(), "public");
  const globe = (await readJson(path.join(pub, "globe.json"))) as GlobeFile;
  const countries: StoreData["countries"] = {};
  for (const f of await readdir(/*turbopackIgnore: true*/ path.join(pub, "countries")))
    if (/^[A-Z]{2}\.json$/.test(f)) countries[f.slice(0, 2)] = await readJson(path.join(pub, "countries", f));
  console.log(`[store] no saved data yet; seeded from public/ (pulled ${globe.pulledAt})`);
  return { globe, countries };
}

/** Upstream mode: take the deployed site's globe data. On failure the data we have stays. */
async function syncGlobe(data: StoreData): Promise<StoreData> {
  store.upstreamAt = Date.now();
  try {
    const globe = await readUpstream<GlobeFile>("/api/globe");
    if (globe?.countries?.length) data.globe = globe;
  } catch (err) {
    console.warn("[upstream] keeping the data we have:", (err as Error).message);
  }
  return data;
}

/** The current data; loads it on first use. */
export async function getData(): Promise<StoreData> {
  if (store.data) {
    if (UPSTREAM && Date.now() - (store.upstreamAt ?? 0) > UPSTREAM_TTL_MS) void syncGlobe(store.data);
    return store.data;
  }
  store.loading ??= load().then((d) => (UPSTREAM ? syncGlobe(d) : d)).finally(() => { store.loading = null; });
  return (store.data ??= await store.loading);
}

/** One country's full event list. In upstream mode it is fetched when the globe data is newer than our copy. */
export async function getCountry(code: string): Promise<CountryFile | undefined> {
  const { globe, countries } = await getData();
  const have = Object.hasOwn(countries, code) ? countries[code] : undefined;
  if (!UPSTREAM || (have && have.pulledAt >= globe.pulledAt) || !globe.countries.some((c) => c.code === code)) return have;
  const file = await readUpstream<CountryFile>(`/api/countries/${code}`).catch(() => null);
  return file ? (countries[code] = file) : have;
}

/**
 * Swap in a completed refresh, then save it. The old file is replaced only once the new one is fully written. A failed
 * save doesn't fail the refresh: the new data is in use either way.
 */
export async function replaceData(data: StoreData): Promise<void> {
  store.data = data;
  const file = path.join(dataDir(), "snapshot.json");
  try {
    await mkdir(/*turbopackIgnore: true*/ dataDir(), { recursive: true });
    await writeFile(/*turbopackIgnore: true*/ `${file}.tmp`, JSON.stringify(data));
    await rename(/*turbopackIgnore: true*/ `${file}.tmp`, file);
  } catch (err) {
    console.error("[store] not saved:", (err as Error).message);
  }
}

export const lastRefresh = () => store.lastRefresh ?? null;
export const setLastRefresh = (r: LastRefresh) => { store.lastRefresh = r; };
export const isRefreshing = () => store.refreshing;
export const setRefreshing = (on: boolean) => { store.refreshing = on; };
