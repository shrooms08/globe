// The current globe data and per-country event lists, in memory, with a copy on disk so a restart starts
// instantly. With no disk copy yet, the committed public/ files are the seed.

import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { CountryFile, GlobeFile } from "../lib/globe-data.ts";

export type StoreData = { globe: GlobeFile; countries: Record<string, CountryFile> };
type Store = { data: StoreData | null; loading: Promise<StoreData> | null; refreshing: boolean };

// One store per process: Next.js bundles startup code and routes separately, so module state is not shared.
const shared = globalThis as typeof globalThis & { __globeStore?: Store };
const store = (shared.__globeStore ??= { data: null, loading: null, refreshing: false });

const root = () => path.resolve(/*turbopackIgnore: true*/ process.cwd());
const liveDir = () => path.resolve(/*turbopackIgnore: true*/ root(), process.env.LIVE_DATA_DIR || "data/live");
const readJson = async (file: string) => JSON.parse(await readFile(/*turbopackIgnore: true*/ file, "utf8"));

async function load(): Promise<StoreData> {
  const saved = path.join(liveDir(), "snapshot.json");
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

/** The current data; loads it on first use. */
export async function getData(): Promise<StoreData> {
  if (store.data) return store.data;
  store.loading ??= load().finally(() => { store.loading = null; });
  return (store.data ??= await store.loading);
}

/** Swap in a completed refresh, then save it. The old file is replaced only once the new one is fully written. */
export async function replaceData(data: StoreData): Promise<void> {
  store.data = data;
  const file = path.join(liveDir(), "snapshot.json");
  await mkdir(/*turbopackIgnore: true*/ liveDir(), { recursive: true });
  await writeFile(/*turbopackIgnore: true*/ `${file}.tmp`, JSON.stringify(data));
  await rename(/*turbopackIgnore: true*/ `${file}.tmp`, file);
}

export const isRefreshing = () => store.refreshing;
export const setRefreshing = (on: boolean) => { store.refreshing = on; };
