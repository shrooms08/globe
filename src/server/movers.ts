// "What moved": the outcomes whose YES price changed most over the recorded history, one per country.

import type { MarkerCategory } from "../theme.ts";
import { toMarkerCategory, type Mover, type Movers } from "../lib/globe-data.ts";
import { inPlayPrice } from "../lib/outcomes.ts";
import { COUNTRY_CENTRES } from "./country-centres.ts";
import type { GEvent } from "./globe-builder.ts";
import { loadHistory, pastPrices, recordPrices } from "./history.ts";
import { findPlaces } from "./tagging.ts";

const MIN_VOLUME_USD = 5_000;
const MIN_POINTS = 3;
const TOP = 5;
const SEVERAL_COUNTRIES = 3;
const ABOUT_LEADERS = /\bleaders?\b|\bout of (power|office)\b/i;
const GROUPS: (MarkerCategory | "all")[] = ["all", "politics", "sports", "weather", "economics", "culture", "esports", "other"];

// Their prices jump with every goal and every forecast, so they only appear under their own chips.
const NOT_IN_ALL: MarkerCategory[] = ["sports", "esports", "weather"];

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

/** The one country an outcome's title names ("Netanyahu - Israel PM"), if it names exactly one. */
function countryOf(title: string): string | null {
  const codes = new Set(findPlaces(title).map((p) => p.code).filter((c) => COUNTRY_CENTRES[c]));
  return codes.size === 1 ? [...codes][0] : null;
}
/**
 * In an event about the leaders of several countries ("Next leader out of power?"), a mover belongs to the country of the
 * outcome that moved. Everywhere else, and when the outcome doesn't say, to one of the event's own countries.
 */
function creditedTo({ event, mover }: Candidate): string[] {
  const own = countryOf(mover.outcomeTitle);
  const leaders = ABOUT_LEADERS.test(event.title) && new Set(event.markets.map((m) => countryOf(m.title)).filter(Boolean)).size >= SEVERAL_COUNTRIES;
  return own && leaders ? [own] : event.countries;
}

/** One mover per country and one country per event: an event about two countries goes to the first that is still free. */
function top(list: Candidate[]): Mover[] {
  const out: Mover[] = [];
  const used = new Set<string>();
  for (const c of list) {
    const { event, mover } = c;
    const code = creditedTo(c).find((x) => !used.has(x) && COUNTRY_CENTRES[x]);
    if (!code) continue;
    used.add(code);
    if (!event.countries.includes(code)) event.countries.push(code); // so its panel lists the event that moved
    out.push({ code, name: COUNTRY_CENTRES[code].name, ...mover });
    if (out.length === TOP) break;
  }
  return out;
}

/** Compare a finished refresh with the recorded prices, then record it too. Call before the countries' lists are built. */
export async function updateMovers(events: GEvent[], now: number): Promise<Movers> {
  await loadHistory();
  const past = pastPrices(now);
  const found = candidates(events, past);
  const inGroup = (g: MarkerCategory | "all") => (c: Candidate) =>
    g === "all" ? !NOT_IN_ALL.includes(c.category) : c.category === g;
  const byCategory = Object.fromEntries(GROUPS.map((g) => [g, top(found.filter(inGroup(g)))])) as Movers["byCategory"];

  const prices = new Map<string, number>();
  for (const e of events) for (const m of e.markets) if (!e.loose.has(m.marketId)) prices.set(m.marketId, m.yesPriceUsd);
  await recordPrices(now, prices).catch((err) => console.error("[history] not saved:", (err as Error).message));
  return { windowMinutes: past.windowMinutes, byCategory };
}
