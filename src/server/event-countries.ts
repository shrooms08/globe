// Which countries each event belongs to, remembered for 120 days after the refresh last saw it, so a position on an event
// that has closed or gone quiet can still be placed on the map. Kept in DATA_DIR, next to the live data.

import { readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { COUNTRY_CENTRES } from "./country-centres.ts";
import { dataDir, getData } from "./store.ts";
import { findPlaces } from "./tagging.ts";
import { readUpstream, UPSTREAM } from "./upstream.ts";

const KEEP_MS = 120 * 86_400_000;
const MOST_COUNTRIES = 2; // as in the globe data: an event's own country and at most one more
const ID = /^[A-Za-z0-9_.-]{1,80}$/;
const ASK_AT_ONCE = 50; // what the deployed site's /api/event-countries accepts

type Entry = { title: string; countries: string[]; lastSeen: string };
type Saved = { version: 1; events: Record<string, Entry> };
type State = { events: Map<string, Entry>; loaded: Promise<void> | null; saving: Promise<void>; savedAt: string | null; note: string };
const shared = globalThis as typeof globalThis & { __eventCountries?: State; __upstreamCountries?: Map<string, string[]> };
const state = (shared.__eventCountries ??= { events: new Map(), loaded: null, saving: Promise.resolve(), savedAt: null, note: "not read yet" });
const asked = (shared.__upstreamCountries ??= new Map()); // upstream answers, so each event is asked about once
const file = () => path.join(/*turbopackIgnore: true*/ dataDir(), "event-countries.json");

/** The saved record, read once. A missing or damaged file means starting empty. */
function load(): Promise<void> {
  return (state.loaded ??= readFile(/*turbopackIgnore: true*/ file(), "utf8").then(
    (text) => {
      const saved = JSON.parse(text) as Saved;
      if (saved?.version !== 1 || typeof saved.events !== "object") throw new Error("unknown format");
      for (const [id, e] of Object.entries(saved.events))
        if (ID.test(id) && Array.isArray(e?.countries) && typeof e.lastSeen === "string") state.events.set(id, { title: String(e.title ?? ""), countries: e.countries.map(String), lastSeen: e.lastSeen });
      state.note = "ok";
    },
    (err: NodeJS.ErrnoException) => {
      state.note = err.code === "ENOENT" ? "started empty: no file yet" : "started empty: the file couldn't be read";
      if (err.code !== "ENOENT") console.error("[event-countries] starting empty:", err.message);
    },
  ).catch((err: Error) => {
    state.events.clear();
    state.note = "started empty: the file was damaged";
    console.error("[event-countries] starting empty:", err.message);
  }));
}

/** Writes one at a time: a temporary file, then a rename, so a crash never leaves half a file. */
function save(): Promise<void> {
  state.saving = state.saving.then(async () => {
    const now = Date.now();
    for (const [id, e] of state.events) if (now - Date.parse(e.lastSeen) > KEEP_MS) state.events.delete(id);
    const saved: Saved = { version: 1, events: Object.fromEntries(state.events) };
    try {
      await writeFile(/*turbopackIgnore: true*/ `${file()}.tmp`, JSON.stringify(saved));
      await rename(/*turbopackIgnore: true*/ `${file()}.tmp`, file());
      state.savedAt = new Date(now).toISOString();
      state.note = "ok";
    } catch (err) {
      console.error("[event-countries] not saved:", (err as Error).message);
    }
  });
  return state.saving;
}

/** After each refresh: every tagged event's countries, seen now. Entries not seen for 120 days are dropped. */
export async function rememberEvents(events: { eventId: string; title: string; countries: string[] }[], seenAt: Date): Promise<void> {
  await load();
  const lastSeen = seenAt.toISOString();
  for (const e of events) if (ID.test(e.eventId) && e.countries.length) state.events.set(e.eventId, { title: e.title, countries: [...e.countries], lastSeen });
  await save();
}

/** For /api/health. */
export async function eventCountriesStatus() {
  await load();
  return { entries: state.events.size, lastSaveAt: state.savedAt, note: state.note };
}

/** Events in the current data, with their countries. Rebuilt when the data changes. */
let index: { pulledAt: string; byEvent: Map<string, string[]> } | null = null;
async function currentIndex(): Promise<Map<string, string[]>> {
  const { globe, countries } = await getData();
  if (index?.pulledAt === globe.pulledAt) return index.byEvent;
  const byEvent = new Map<string, string[]>();
  const add = (eventId: string, code: string) => { const list = byEvent.get(eventId) ?? []; if (!list.includes(code)) byEvent.set(eventId, [...list, code]); };
  for (const [code, file] of Object.entries(countries)) for (const e of file.events) add(e.eventId, code);
  for (const c of globe.countries) for (const e of c.topEvents) add(e.eventId, c.code); // all there is in upstream mode
  index = { pulledAt: globe.pulledAt, byEvent };
  return byEvent;
}

/** Current data, then the record. Nothing is fetched and nothing is saved. */
export async function knownCountries(ids: string[]): Promise<Map<string, string[]>> {
  await load();
  const now = await currentIndex();
  const out = new Map<string, string[]>();
  for (const id of ids) {
    const found = now.get(id) ?? state.events.get(id)?.countries;
    if (found) out.set(id, found);
  }
  return out;
}

/** The countries a title names, as a last resort: the dictionary the tagger uses, at most two. Not saved. */
export const fromTitle = (title: string) =>
  [...new Set(findPlaces(title).map((h) => h.code).filter((c) => Object.hasOwn(COUNTRY_CENTRES, c)))].slice(0, MOST_COUNTRIES);

/**
 * Each event's countries, empty when none can be found: current data, then the record, then (in upstream mode) the deployed
 * site, and last the tagger on the title. What the tagger finds is saved, so it is only worked out once.
 */
export async function countriesOf(events: { eventId: string | null; title: string }[]): Promise<Map<string, string[]>> {
  const ids = [...new Set(events.map((e) => e.eventId).filter((id): id is string => !!id && ID.test(id)))];
  const out = await knownCountries(ids);
  if (UPSTREAM) {
    for (const id of ids) if (!out.has(id) && asked.get(id)?.length) out.set(id, asked.get(id)!);
    const ask = ids.filter((id) => !out.has(id) && !asked.has(id));
    for (let i = 0; i < ask.length; i += ASK_AT_ONCE) {
      const batch = ask.slice(i, i + ASK_AT_ONCE);
      const answer = await readUpstream<{ countries: Record<string, string[]> }>(`/api/event-countries?ids=${batch.join(",")}`).catch(() => null);
      for (const id of batch) {
        const found = answer?.countries?.[id];
        if (Array.isArray(found) && found.length) out.set(id, found);
        if (answer) asked.set(id, found ?? []); // a site that answered: don't ask about this one again
      }
    }
  }
  let learned = false;
  for (const e of events) {
    if (!e.eventId || !ID.test(e.eventId) || out.has(e.eventId)) continue;
    const found = fromTitle(e.title);
    out.set(e.eventId, found);
    if (found.length) {
      state.events.set(e.eventId, { title: e.title, countries: found, lastSeen: new Date().toISOString() });
      learned = true;
    }
  }
  if (learned) void save();
  return out;
}
