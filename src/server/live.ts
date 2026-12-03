// Live prices for the events a visitor is looking at: one Jupiter request per event, cached for 15 seconds and
// shared by all visitors. Reads never wait on Jupiter: they return what is known and say how many are on the way.

import type { MarkerCategory } from "../theme.ts";
import { toMarkerCategory, type LiveEvent, type LivePrices } from "../lib/globe-data.ts";
import { openMarkets } from "./globe-builder.ts";
import { fetchEvent, jupiterQueue } from "./jupiter.ts";
import { getData } from "./store.ts";

const TTL_MS = 15_000;
const TOP = 8;
const MAX_WAITING = 40; // beyond this, new events wait for a later read instead of growing the queue
const KEEP_MS = 10 * 60_000;

type Entry = { event: LiveEvent | null; checkedAt: number; loading: boolean };
const shared = globalThis as typeof globalThis & { __livePrices?: Map<string, Entry> };
const cache = (shared.__livePrices ??= new Map());

function load(eventId: string, entry: Entry) {
  entry.loading = true;
  cache.set(eventId, entry);
  fetchEvent(eventId)
    .then((ev) => {
      const markets = openMarkets(ev);
      entry.event = { eventId, fetchedAt: new Date().toISOString(), openMarkets: markets.length, markets };
    })
    .catch((err) => console.error("[live]", err instanceof Error ? err.message : err)) // keep the last known prices
    .finally(() => {
      entry.loading = false;
      entry.checkedAt = Date.now();
    });
}

/**
 * Prices for the country's top 8 events by 24h volume, or its top 8 in one category, or (while someone is trading)
 * one event with all of its outcomes. Null: unknown country.
 */
export async function livePrices(code: string, category: MarkerCategory | null, only: string | null = null): Promise<LivePrices | null> {
  const country = (await getData()).countries[code];
  if (!country) return null;
  const now = Date.now();
  for (const [id, e] of cache) if (!e.loading && now - e.checkedAt > KEEP_MS) cache.delete(id);

  const top = only
    ? country.events.filter((e) => e.eventId === only)
    : country.events.filter((e) => !category || toMarkerCategory(e.category) === category).slice(0, TOP);
  const events: LiveEvent[] = [];
  let pending = 0;
  for (const { eventId } of top) {
    const entry = cache.get(eventId) ?? { event: null, checkedAt: 0, loading: false };
    if (!entry.loading && now - entry.checkedAt > TTL_MS && jupiterQueue.waiting("live") < MAX_WAITING) load(eventId, entry);
    if (entry.loading) pending++;
    if (entry.event) events.push(only ? entry.event : { ...entry.event, markets: entry.event.markets.slice(0, 3) });
  }
  return { code, category, pending, events };
}
