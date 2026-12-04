// Which outcomes are still in play, and the order they are listed in. Date and numeric ladders ("December 5, December 6"
// or "20°C, 21°C") read in ascending order; anything else keeps the order it came in, highest YES price first. Jupiter
// doesn't label ladders, so they are recognised from the titles: every outcome must fit, or the event isn't one.

import type { GlobeEvent, GlobeMarket } from "./globe-data.ts";

/** YES from 2 to 98 cents, as shown on screen. Anything else is nearly settled. */
export const inPlayPrice = (usd: number) => {
  const cents = Math.round(usd * 100);
  return cents >= 2 && cents <= 98;
};
export const inPlay = (m: GlobeMarket) => inPlayPrice(m.yesPriceUsd);
/** The only outcome of a plain yes-or-no market: its name adds nothing. */
export const isPlainYes = (title: string) => /^yes$/i.test(title);
const LONG_SHOT = 10; // cents
const cents = (m: GlobeMarket) => Math.round(m.yesPriceUsd * 100);
const highest = (markets: GlobeMarket[]) => markets.reduce<GlobeMarket | null>((best, m) => (best && best.yesPriceUsd >= m.yesPriceUsd ? best : m), null);

/** In-play outcomes before nearly settled ones; the order within each group stays. */
export const inPlayFirst = (markets: GlobeMarket[]) => [...markets.filter(inPlay), ...markets.filter((m) => !inPlay(m))];

/**
 * The outcome that speaks for an event, and what to say about it. A match's winner, if it has one, comes before its side
 * markets. "Nearly settled" needs every outcome to be decided, or one above 98 cents with nothing else above 10.
 * label: null when there is only one outcome and it isn't settled.
 */
export function leader({ markets, openMarkets }: Pick<GlobeEvent, "markets" | "openMarkets">): { market: GlobeMarket; label: string | null } | null {
  const top = highest(markets);
  if (!top) return null;
  const favourite = highest(markets.filter((m) => m.winner));
  if (favourite && cents(favourite) > 98) return { market: favourite, label: `Nearly settled: ${favourite.title}` };
  const open = markets.filter(inPlay);
  if (!open.length || (cents(top) > 98 && open.every((m) => cents(m) <= LONG_SHOT))) {
    // All of them all but ruled out: naming one would say the opposite.
    const name = cents(top) > 98 ? `: ${top.title}` : isPlainYes(top.title) && openMarkets === 1 ? ": No" : "";
    return { market: top, label: `Nearly settled${name}` };
  }
  const market = favourite ?? highest(open)!;
  return { market, label: openMarkets < 2 ? null : `Leading: ${market.title}` };
}
/** The outcomes to keep when only a few are sent: the leader, then those in play. leader() says the same about them. */
export function leaderFirst(markets: GlobeMarket[]): GlobeMarket[] {
  const first = leader({ markets, openMarkets: markets.length })?.market;
  return first ? [first, ...inPlayFirst(markets).filter((m) => m !== first)] : markets;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const RECENT_MS = 60 * 86_400_000; // a date that passed this recently can still be waiting to settle
const isNone = (title: string) => /^no\b/i.test(title); // "No change", "No meeting by March 31"

/** "December 5", "June 30, 2027", "March 2027". Without a year, the first such date that isn't long gone. */
function dateValue(title: string, now: number): number | null {
  if (isNone(title)) return Infinity;
  const m = /^([a-z]{3,9})\.?(?: (\d{1,2}))?(?:,? (\d{4}))?(?: meeting)?$/i.exec(title.trim());
  const month = m ? MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) : -1;
  if (!m || month < 0 || !(m[2] || m[3])) return null;
  const on = (year: number) => Date.UTC(year, month, Number(m[2] ?? 1));
  if (m[3]) return on(Number(m[3]));
  const year = new Date(now).getUTCFullYear();
  return [year - 1, year, year + 1].map(on).find((d) => d >= now - RECENT_MS) ?? null;
}

const NUMBER = /(?<![\w.])-?\d[\d,]*(?:\.\d+)?([kmbt](?![a-z]))?/gi;
const SCALE: Record<string, number> = { k: 1e3, m: 1e6, b: 1e9, t: 1e12 };
const BELOW = /<|≤|\b(below|under|less|fewer|lower)\b/i;
const ABOVE = /\+|>|≥|\b(above|over|more|higher|greater)\b/i;
const DOWN = /\b(decrease|cut)\b/i;
const FILLER = /\b(below|under|less|fewer|lower|above|over|more|higher|greater|than|or|to|increase|decrease|hike|cut)\b/gi;

/** A title's first number, and its other words: in a ladder those are the same throughout ("bps", "seats"). */
function numberValue(title: string): { value: number; words: string } | null {
  if (isNone(title)) return { value: 0, words: "" };
  const found = [...title.matchAll(NUMBER)];
  if (!found.length) return null;
  const unit = found[0][1] ?? found[1]?.[1]; // "85-90m": both are millions
  const size = parseFloat(found[0][0].replace(/,/g, "")) * (unit ? SCALE[unit.toLowerCase()] : 1);
  // "<68%" comes before "68-70%", and "78%+" after "78%".
  const edge = (BELOW.test(title) ? -1 : ABOVE.test(title) ? 1 : 0) * Math.max(1, Math.abs(size)) * 1e-6;
  return { value: (size + edge) * (DOWN.test(title) ? -1 : 1), words: title.replace(NUMBER, "").replace(FILLER, "").replace(/\P{L}/gu, "").toLowerCase() };
}

export function naturalOrder<T extends { title: string }>(outcomes: T[], now: number): T[] {
  const ascending = (values: number[]) => outcomes.map((o, i) => ({ o, v: values[i] })).sort((a, b) => (a.v < b.v ? -1 : a.v > b.v ? 1 : 0)).map((x) => x.o);
  const dates = outcomes.map((o) => dateValue(o.title, now));
  if (dates.every((d) => d !== null) && dates.some(Number.isFinite)) return ascending(dates as number[]);
  const numbers = outcomes.map((o) => numberValue(o.title));
  const words = new Set(outcomes.flatMap((o, i) => (isNone(o.title) ? [] : [numbers[i]?.words])));
  return words.size === 1 && !words.has(undefined) ? ascending(numbers.map((n) => n!.value)) : outcomes;
}
