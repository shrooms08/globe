// Live prices for the events a visitor is looking at: one Jupiter request per event, cached for 15 seconds and
// shared by all visitors. Reads never wait on Jupiter: they return what is known and say how many are on the way.

import type { MarkerCategory } from "../theme.ts";
import { toMarkerCategory, type LiveEvent, type LivePrices } from "../lib/globe-data.ts";
import { leaderFirst } from "../lib/outcomes.ts";
import { openMarkets } from "./globe-builder.ts";
import { fetchEvent, jupiterQueue } from "./jupiter.ts";
import { getCountry, getData } from "./store.ts";
import { readUpstream, UPSTREAM } from "./upstream.ts";

const TTL_MS = 15_000;
const TOP = 8;
const MAX_WAITING = 40; // beyond this, new events wait for a later read instead of growing the queue
const KEEP_MS = 10 * 60_000;

type Entry = { event: LiveEvent | null; checkedAt: number; loading: boolean };
const shared = globalThis as typeof globalThis & {
  __livePrices?: Map<string, Entry>;
  __upstreamPrices?: Map<string, { at: number; reply: Promise<LivePrices | null> }>;
};
const cache = (shared.__livePrices ??= new Map());
const upstreamCache = (shared.__upstreamPrices ??= new Map());

/** Upstream mode: the deployed site's own answer, kept for 15 seconds once nothing in it is still on its way. */
function upstreamPrices(path: string): Promise<LivePrices | null> {
  const now = Date.now();
  for (const [p, e] of upstreamCache) if (now - e.at > TTL_MS) upstreamCache.delete(p);
  let entry = upstreamCache.get(path);
  if (!entry) {
    upstreamCache.set(path, (entry = { at: now, reply: readUpstream<LivePrices>(path) }));
    const forget = () => upstreamCache.delete(path);
    entry.reply.then((r: LivePrices | null) => { if (r?.pending) forget(); }, forget);
  }
  return entry.reply;
}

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
 * Prices for the country's top 8 events by 24h volume, or its top 8 in one category (and perhaps one league), or (while someone is trading)
 * one event with all of its outcomes. `open` is the event whose row is expanded: it is added if it isn't in the top 8,
 * and comes with all of its outcomes, from the last refresh until its live prices arrive. Null: unknown country.
 */
export async function livePrices(code: string, category: MarkerCategory | null, only: string | null = null, open: string | null = null, league: string | null = null): Promise<LivePrices | null> {
  if (UPSTREAM) {
    void getCountry(code); // the order checks look markets up in it
    const query = new URLSearchParams({ ...(category && { category }), ...(league && { league }), ...(only && { event: only }), ...(open && { open }) });
    return upstreamPrices(`/api/live/${code}?${query}`).catch(() => ({ code, category, pending: 0, events: [] }));
  }
  const country = (await getData()).countries[code];
  if (!country) return null;
  const now = Date.now();
  for (const [id, e] of cache) if (!e.loading && now - e.checkedAt > KEEP_MS) cache.delete(id);

  const top = only
    ? country.events.filter((e) => e.eventId === only)
    : country.events.filter((e) => (!category || toMarkerCategory(e.category) === category) && (!league || e.league === league)).slice(0, TOP);
  const expanded = only ? undefined : country.events.find((e) => e.eventId === open);
  if (expanded && !top.includes(expanded)) top.push(expanded);
  const events: LiveEvent[] = [];
  let pending = 0;
  for (const e of top) {
    const { eventId } = e;
    const entry = cache.get(eventId) ?? { event: null, checkedAt: 0, loading: false };
    if (!entry.loading && now - entry.checkedAt > TTL_MS && jupiterQueue.waiting("live") < MAX_WAITING) load(eventId, entry);
    if (entry.loading) pending++;
    const live = entry.event;
    if (e === expanded) events.push(live && live.fetchedAt > e.fetchedAt ? live : { eventId, fetchedAt: e.fetchedAt, openMarkets: e.openMarkets, markets: e.markets });
    else if (live) events.push(only ? live : { ...live, markets: leaderFirst(live.markets).slice(0, 3) });
  }
  return { code, category, pending, events };
}
