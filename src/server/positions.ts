// A wallet's prediction positions, with each one's countries and how it ended. Read-only: nothing here builds, signs or
// sends anything. One Jupiter request per wallet per minute, except just after that wallet's own order ends.

import type { PositionsReply, PositionStatus, WorldPosition } from "../lib/positions.ts";
import { COUNTRY_CENTRES } from "./country-centres.ts";
import { countriesOf, fromTitle } from "./event-countries.ts";
import { fetchPositions } from "./jupiter.ts";
import { findMarket } from "./order-preview.ts";

const FRESH_MS = 60_000;
const AFTER_ORDER_MS = 30_000; // after an order ends, the new position can take a few reads to show up
const AFTER_ORDER_FRESH_MS = 5_000;
const PAGE = 100;

// The same map orders.ts empties when one of this wallet's orders ends: an empty slot read within the minute means
// an order just ended, and the next half minute may read again sooner.
type Entry = { at: number; reply: Promise<PositionsReply> };
const shared = globalThis as typeof globalThis & { __positions?: Map<string, unknown>; __positionsRead?: Map<string, { at: number; soonUntil: number }> };
const cache = (shared.__positions ??= new Map()) as Map<string, Entry>;
const reads = (shared.__positionsRead ??= new Map());

const usd = (v: unknown) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v) / 1e6);
const cents = (n: number) => Math.round(n * 100) / 100;

function statusOf(p: any): PositionStatus {
  const result = p.marketMetadata?.result;
  if (result === "yes" || result === "no") return (result === "yes") === !!p.isYes ? "won" : "lost";
  if (p.claimable === true) return "won";
  const market = p.marketMetadata?.status;
  if (market === "open" || (market == null && p.valueUsd != null)) return "open";
  return "closed";
}

/** Jupiter's positions in our shape. countries: what the lookup found for each event. Also used by the demo. */
export async function shapePositions(raw: any[], hasMore: boolean, countries: Map<string, string[]>): Promise<PositionsReply> {
  const positions = await Promise.all(
    raw.map(async (p): Promise<WorldPosition> => {
      const status = statusOf(p);
      const shares = Number(p.contractsDecimal);
      const valueUsd = usd(p.valueUsd);
      const costUsd = usd(p.totalCostUsd ?? p.sizeUsd);
      const payoutUsd = usd(p.payoutUsd);
      const eventId: string | null = p.eventId ?? p.eventMetadata?.eventId ?? p.marketMetadata?.eventId ?? null;
      const title = p.eventMetadata?.title ?? "";
      const ours = usd(p.pnlUsd);
      const worked = costUsd === null ? null
        : status === "open" ? (valueUsd === null ? null : valueUsd - costUsd)
        : status === "won" ? (payoutUsd ?? shares) - costUsd
        : status === "lost" ? -costUsd
        : null;
      return {
        // The fields the positions panel already reads, with the same meaning as before.
        id: p.pubkey,
        marketId: p.marketId,
        market: title,
        outcome: (await findMarket(p.marketId))?.market.title ?? p.marketMetadata?.title ?? "",
        side: p.isYes ? "yes" : "no",
        shares,
        avgPriceUsd: usd(p.avgPriceUsd) ?? 0,
        valueUsd,
        // New.
        eventId,
        countries: eventId ? countries.get(eventId) ?? [] : fromTitle(title),
        costUsd,
        pnlUsd: ours ?? (worked === null ? null : cents(worked)),
        openedAt: Number.isFinite(Number(p.openedAt)) && p.openedAt ? new Date(Number(p.openedAt) * 1000).toISOString() : null,
        status,
        claimable: p.claimable === true,
        payoutUsd,
      };
    }),
  );
  const worth = (p: WorldPosition) => (p.status === "open" ? p.valueUsd ?? 0 : p.status === "won" ? p.payoutUsd ?? p.shares : 0);
  return {
    positions,
    totals: {
      count: positions.length,
      totalValueUsd: cents(positions.reduce((n, p) => n + worth(p), 0)),
      totalPnlUsd: cents(positions.reduce((n, p) => n + (p.pnlUsd ?? 0), 0)),
      countryCount: new Set(positions.flatMap((p) => p.countries)).size,
    },
    truncated: hasMore,
    readAt: new Date().toISOString(),
    places: Object.fromEntries(
      [...new Set(positions.flatMap((p) => p.countries))].filter((c) => Object.hasOwn(COUNTRY_CENTRES, c)).map((c) => [c, { name: COUNTRY_CENTRES[c].name, lat: COUNTRY_CENTRES[c].lat, lng: COUNTRY_CENTRES[c].lng }]),
    ),
  };
}

async function readPositions(owner: string): Promise<PositionsReply> {
  const { data, pagination } = await fetchPositions(owner);
  // Open ones and won ones not yet claimed, as before: anything with contracts left that hasn't been paid out.
  const kept = (data as any[]).filter((p) => Number(p.contractsDecimal) > 0 && !p.claimed);
  const countries = await countriesOf(kept.map((p) => ({ eventId: p.eventId ?? p.eventMetadata?.eventId ?? p.marketMetadata?.eventId ?? null, title: p.eventMetadata?.title ?? "" })));
  return shapePositions(kept, pagination?.hasNext === true || (data as any[]).length > PAGE, countries);
}

/** A wallet's positions, from a cache that asks Jupiter at most once a minute per wallet. */
export function positions(owner: string): Promise<PositionsReply> {
  const now = Date.now();
  const read = reads.get(owner);
  // Read in the last minute but the cache is empty: an order of this wallet's just ended.
  if (read && now - read.at < FRESH_MS && !cache.has(owner) && now > read.soonUntil) read.soonUntil = now + AFTER_ORDER_MS;
  const fresh = read && now < read.soonUntil ? AFTER_ORDER_FRESH_MS : FRESH_MS;
  for (const [a, e] of cache) if (now - e.at > FRESH_MS) cache.delete(a);
  for (const [a, r] of reads) if (now - r.at > FRESH_MS + AFTER_ORDER_MS) reads.delete(a);
  let entry = cache.get(owner);
  if (!entry || now - entry.at > fresh) {
    entry = { at: now, reply: readPositions(owner) };
    cache.set(owner, entry);
    reads.set(owner, { at: now, soonUntil: read?.soonUntil ?? 0 });
    const failed = entry;
    entry.reply.catch(() => { failed.at = Date.now() - FRESH_MS + AFTER_ORDER_FRESH_MS; }); // a failed read may be tried again in a few seconds
  }
  return entry.reply;
}
