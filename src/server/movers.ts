// "What moved": the outcomes whose YES price changed most over the recorded history, one per country.

import type { MarkerCategory } from "../theme.ts";
import { toMarkerCategory, type Mover, type Movers } from "../lib/globe-data.ts";
import { inPlayPrice } from "../lib/outcomes.ts";
import { COUNTRY_CENTRES } from "./country-centres.ts";
import type { GEvent } from "./globe-builder.ts";
import { loadHistory, pastPrices, recordPrices } from "./history.ts";

const MIN_VOLUME_USD = 5_000;
const MIN_POINTS = 3;
const TOP = 5;
const HOUR_MS = 60 * 60_000;
const GROUPS: (MarkerCategory | "all")[] = ["all", "politics", "sports", "weather", "economics", "culture", "esports", "other"];

/** A match under way, or starting within 3 hours. Jupiter's isLive misses many, so the start time counts too. */
const isMatchNow = (e: GEvent, now: number) =>
  e.isLive || (e.beginsAt !== null && e.beginsAt > now - 24 * HOUR_MS && e.beginsAt < now + 3 * HOUR_MS);

type Candidate = { event: GEvent; category: MarkerCategory; mover: Omit<Mover, "code" | "name"> };

/** Each event's biggest qualifying change, largest first, ties by 24h volume. */
function candidates(events: GEvent[], past: ReturnType<typeof pastPrices>): Candidate[] {
  const found: Candidate[] = [];
  for (const event of events) {
    if (event.volume24hUsd < MIN_VOLUME_USD) continue;
    let best: Candidate | null = null;
    for (const m of event.markets) {
      const then = event.loose.has(m.marketId) ? null : past.first(m.marketId);
      if (then === null || !(inPlayPrice(then) || inPlayPrice(m.yesPriceUsd))) continue;
      const points = Math.round((m.yesPriceUsd - then) * 1000) / 10;
      if (Math.abs(points) < MIN_POINTS || Math.abs(points) <= Math.abs(best?.mover.points ?? 0)) continue;
      best = {
        event,
        category: toMarkerCategory(event.category),
        mover: {
          eventId: event.eventId, eventTitle: event.title, marketId: m.marketId, outcomeTitle: m.title,
          priceThen: then, priceBefore: past.latest(m.marketId), priceNow: m.yesPriceUsd, points,
        },
      };
    }
    if (best) found.push(best);
  }
  return found.sort((a, b) => Math.abs(b.mover.points) - Math.abs(a.mover.points) || b.event.volume24hUsd - a.event.volume24hUsd);
}

/** One mover per country and one country per event: an event about two countries goes to the first that is still free. */
function top(list: Candidate[]): Mover[] {
  const out: Mover[] = [];
  const used = new Set<string>();
  for (const { event, mover } of list) {
    const code = event.countries.find((c) => !used.has(c) && COUNTRY_CENTRES[c]);
    if (!code) continue;
    used.add(code);
    out.push({ code, name: COUNTRY_CENTRES[code].name, ...mover });
    if (out.length === TOP) break;
  }
  return out;
}

/** Compare a finished refresh with the recorded prices, then record it too. */
export async function updateMovers(events: GEvent[], now: number): Promise<Movers> {
  await loadHistory();
  const past = pastPrices(now);
  const found = candidates(events, past);
  const inGroup = (g: MarkerCategory | "all") => (c: Candidate) =>
    g === "all"
      ? c.category !== "weather" && !((c.category === "sports" || c.category === "esports") && isMatchNow(c.event, now))
      : c.category === g;
  const byCategory = Object.fromEntries(GROUPS.map((g) => [g, top(found.filter(inGroup(g)))])) as Movers["byCategory"];

  const prices = new Map<string, number>();
  for (const e of events) for (const m of e.markets) if (!e.loose.has(m.marketId)) prices.set(m.marketId, m.yesPriceUsd);
  await recordPrices(now, prices).catch((err) => console.error("[history] not saved:", (err as Error).message));
  return { windowMinutes: past.windowMinutes, byCategory };
}
