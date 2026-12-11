// Turns Jupiter events into the globe data. Shared by scripts/build-globe.ts and the live refresher.
//
// Selection: active (event volume24hr > 0), not multi-leg, tagged country != NONE.
// Countries per event: primary = the tagger's country; secondary = the strongest different country found in
// the event TITLE alone. Max two. An event counts toward each of its countries; grand totals count it once.
// Categories: lower-cased; "climate & science" -> "weather"; titles starting with "Highest temperature",
// "Lowest temperature" or "Precipitation" -> "weather".

import type { CountryFile, GlobeEvent, GlobeFile, GlobeMarket } from "../lib/globe-data.ts";
import { leaderFirst } from "../lib/outcomes.ts";
import { COUNTRY_CENTRES } from "./country-centres.ts";
import { isUnclear, isWinner, outcomeLabel } from "./outcome-label.ts";
import { curatedCountries, findPlaces, isMultiLegJupiter, jupiterTagInput, leagueCountries, tagEvent, tokenize } from "./tagging.ts";

const TOP_EVENTS = 8;
const TOP_MARKETS = 3;
const MAX_GAP = 50_000; // 5 cents. With nobody selling, an unlikely outcome can be "priced" at 90 cents.
const WEATHER_TITLE = /^(Highest temperature|Lowest temperature|Precipitation)/;

const round2 = (n: number) => Math.round(n * 100) / 100;
const round3 = (n: number) => Math.round(n * 1000) / 1000;
const microToUsd = (v: unknown) => Number(v ?? 0) / 1e6;

// ---------- secondary-country terms ----------
// A secondary country may come from: a country name, demonym, city, region, named leader, sports club or
// national team, or an armed/political group tied to one territory (Hamas, Hezbollah, Houthis, Taliban).
// It may NOT come from an institution, agency, party, central bank, market index, currency, or a league /
// competition name. This applies to the secondary country only; primary tagging is unchanged.

// Acronyms that are places, clubs/national teams or named leaders (all other short all-caps terms are
// institutions, agencies, leagues or indices: GOP, SEC, FDA, NBA, EPL, BoJ, AfD, ...).
const ALLOWED_ACRONYMS = new Set([
  "US", "U.S.", "USA", "U.S.A.", "UK", "U.K.", "UAE", "EU", "DRC", "DPRK", "NYC", "DC", "D.C.", // places
  "PSG", "PSV", "USMNT", "USWNT", // clubs and national teams
  "MBS", "AOC", // named leaders
]);
const NOT_SECONDARY_TERMS = new Set([
  // US institutions, agencies, parties, programmes, events, markets
  "Fed", "Federal Reserve", "FOMC", "Fed funds", "Federal funds", "Bureau of Labor Statistics", "Nonfarm payrolls",
  "Jobless claims", "Treasury yield", "U.S. Treasury", "Congress", "Senate", "House of Representatives", "Supreme Court",
  "White House", "Pentagon", "Democrats", "Democrat", "Democratic Party", "Democratic", "Republicans", "Republican",
  "Republican Party", "Midterms", "Midterm", "Electoral College", "Medicaid", "Medicare", "Wall Street", "Silicon Valley",
  "Hollywood", "AAA gas",
  // competitions (leagues are also caught by LEAGUE_WORDS below)
  "Super Bowl", "World Series", "Stanley Cup", "March Madness", "College Basketball", "College Football", "Big Ten",
  // other institutions and parties
  "Kremlin", "Knesset", "Banxico", "Bundesbank", "Copom", "Vox", "Bundestag", "PBoC",
  // markets, indices, currencies
  "Nasdaq", "Dow", "Dow Jones", "Nikkei", "Sensex", "Nifty", "Bovespa", "Ibovespa", "FTSE", "KOSPI",
  "Yen", "Yuan", "Rupee", "Peso", "Ruble", "Rouble", "Lira", "Sterling", "Euro",
]);
const INSTITUTION_WORDS =
  /\b(Bank|Banque|Banco|Reserve|Federal|Court|Congress|Senate|House|Parliament|Party|Ministry|Treasury|Agency|Commission|Council|Assembly)\b/i;
const LEAGUE_WORDS = /\b(League|Liga|Ligue|Serie|S[ée]rie|Bundesliga|Premiership|Premier|Championship|Cup|Copa|Coupe|Pokal)\b/i;

function isSecondaryTerm(term: string): boolean {
  if (ALLOWED_ACRONYMS.has(term)) return true;
  if (NOT_SECONDARY_TERMS.has(term)) return false;
  if (/\d/.test(term)) return false; // indices and numbered leagues: S&P 500, CAC 40, 2. Bundesliga, Big 12
  if (/^[A-Z&.]{2,6}$/.test(term) || /^[A-Z][a-z]?[A-Z]+$/.test(term)) return false; // GOP, SEC, FDA, NBA, BoJ, AfD
  if (/^(United States|United Kingdom|United Arab Emirates)/.test(term)) return true;
  if (INSTITUTION_WORDS.test(term) || LEAGUE_WORDS.test(term)) return false;
  return true;
}

// Extra terms used for the secondary country only (not added to the shared dictionary, so primary tagging
// cannot change). They exist to beat the shorter, wrong matches inside them.
const SECONDARY_EXTRA_TERMS: { term: string; code: string }[] = [
  { term: "US Sassuolo", code: "IT" }, // Italian club; "US" = Unione Sportiva, not the United States
  { term: "Racing Club de Lens", code: "FR" }, // French club; not "Racing Club" (AR)
];
const EXTRA_TOKENS = SECONDARY_EXTRA_TERMS.map((e) => ({ ...e, toks: tokenize(e.term).map((t) => t.toLowerCase()) }));

type Span = { code: string; term: string; pos: number; len: number };

// All matches in the title, with overlaps resolved so the longest term wins (then the earliest).
function titleMatches(title: string): Span[] {
  const spans: Span[] = findPlaces(title).map((h) => ({ ...h, len: tokenize(h.term).length }));
  const toks = tokenize(title).map((t) => t.toLowerCase());
  for (const e of EXTRA_TOKENS)
    for (let i = 0; i + e.toks.length <= toks.length; i++)
      if (e.toks.every((t, k) => toks[i + k] === t)) spans.push({ code: e.code, term: e.term, pos: i, len: e.toks.length });
  spans.sort((a, b) => b.len - a.len || a.pos - b.pos);
  const kept: Span[] = [];
  for (const s of spans)
    if (!kept.some((k) => s.pos < k.pos + k.len && k.pos < s.pos + s.len)) kept.push(s);
  return kept.sort((a, b) => a.pos - b.pos);
}

// Strongest country in the title other than the primary: most mentions, then earliest mention, then code.
export function secondaryFromTitle(title: string, primary: string): string | null {
  const byCode = new Map<string, { n: number; first: number }>();
  for (const h of titleMatches(title)) {
    if (h.code === primary || !isSecondaryTerm(h.term)) continue;
    const r = byCode.get(h.code) ?? { n: 0, first: h.pos };
    r.n++;
    byCode.set(h.code, r);
  }
  const ranked = [...byCode].sort((a, b) => b[1].n - a[1].n || a[1].first - b[1].first || a[0].localeCompare(b[0]));
  return ranked[0]?.[0] ?? null;
}

// recategorised = the original (lower-cased) category when it was changed to "weather", else "".
function categoryOf(ev: any, title: string): { category: string; recategorised: string } {
  const original = String(ev.category || "unknown").toLowerCase();
  if (original !== "weather" && (WEATHER_TITLE.test(title) || original === "climate & science"))
    return { category: "weather", recategorised: original };
  return { category: original, recategorised: "" };
}

function closeTimeIso(ev: any): string | null {
  const t = Date.parse(ev.metadata?.closeTime ?? "");
  if (!Number.isNaN(t)) return new Date(t).toISOString();
  const open = (ev.markets ?? []).filter((m: any) => m.status === "open" && m.closeTime).map((m: any) => m.closeTime);
  return open.length ? new Date(Math.min(...open) * 1000).toISOString() : null;
}

/** All open markets with a YES price, highest YES price first (the leading outcome first). */
export function openMarkets(ev: any): GlobeMarket[] {
  const open = (ev.markets ?? []).filter((m: any) => m.status === "open" && m.pricing?.buyYesPriceUsd != null);
  const isMatch = open.filter(isWinner).length <= 3; // two sides, and perhaps a draw
  const uses = new Map<string, number>();
  for (const m of open) if (!isUnclear(m)) uses.set(outcomeLabel(m), (uses.get(outcomeLabel(m)) ?? 0) + 1);
  return open
    .sort((a: any, b: any) => b.pricing.buyYesPriceUsd - a.pricing.buyYesPriceUsd || String(a.marketId).localeCompare(String(b.marketId)))
    .map((m: any) => ({
      marketId: m.marketId,
      title: outcomeLabel(m),
      ...((isUnclear(m) || uses.get(outcomeLabel(m))! > 1) && { unclear: true as const }),
      ...(isMatch && isWinner(m) && { winner: true as const }),
      yesPriceUsd: round3(microToUsd(m.pricing.buyYesPriceUsd)),
      noPriceUsd: m.pricing.buyNoPriceUsd == null ? null : round3(microToUsd(m.pricing.buyNoPriceUsd)),
    }));
}

/** One selected event, compact: everything the globe needs, without the raw Jupiter payload. */
export type GEvent = {
  eventId: string; title: string; category: string; volume24hUsd: number; closeTime: string | null;
  markets: GlobeMarket[]; countries: string[]; recategorised: string;
  league?: string; // sports and esports: Jupiter's subcategory
  fetchedAt: string; // when these prices were fetched from Jupiter (ISO)
  // For "What moved" only (src/server/movers.ts); never published.
  loose: Set<string>; // outcomes whose buy and sell price are too far apart for the price to mean much
};

/** Event shape shared by globe.json topEvents (3 markets, the leader first) and countries/<CODE>.json (all open markets). */
export const eventOut = (e: GEvent, marketLimit?: number): GlobeEvent => ({
  eventId: e.eventId,
  ...(e.league && { league: e.league }),
  title: e.title,
  category: e.category,
  volume24hUsd: round2(e.volume24hUsd),
  closeTime: e.closeTime,
  fetchedAt: e.fetchedAt,
  openMarkets: e.markets.length,
  markets: marketLimit ? leaderFirst(e.markets).slice(0, marketLimit) : e.markets,
});
const byVolume = (a: GEvent, b: GEvent) => b.volume24hUsd - a.volume24hUsd || a.eventId.localeCompare(b.eventId);

/** The globe's view of one raw Jupiter event, or null when it is not selected. Volume is checked before tagging. */
export function toGlobeEvent(ev: any, fetchedAt: string): GEvent | null {
  const vol = microToUsd(ev.volume24hr);
  if (!(vol > 0) || isMultiLegJupiter(ev)) return null;
  // A sports event in a national league belongs to that league's country (and Canada for its Canadian teams), whatever
  // the words say: a club called "US Cremonese" is not in the United States. Everything else is tagged from its words.
  // A marquee event the words can't place may be on the curated list; it never changes a country the tagger found.
  const league = leagueCountries(ev);
  const tagged = league ? null : tagEvent(jupiterTagInput(ev)).country;
  const curated = tagged === "NONE" ? curatedCountries(ev.eventId) : null;
  const fixed = league ?? curated;
  const primary = fixed?.[0] ?? tagged;
  if (!primary || primary === "NONE") return null;
  const title = ev.metadata?.title ?? "";
  const secondary = fixed ? fixed[1] ?? null : secondaryFromTitle(title, primary);
  const { category, recategorised } = categoryOf(ev, title);
  const sub = String(ev.subcategory ?? "").toLowerCase();
  const leagueCode = (category === "sports" || category === "esports") && /^[a-z0-9-]{1,24}$/.test(sub) ? sub : undefined;
  return {
    eventId: ev.eventId,
    ...(leagueCode && { league: leagueCode }),
    title,
    category,
    volume24hUsd: vol,
    closeTime: closeTimeIso(ev),
    markets: openMarkets(ev),
    countries: secondary ? [primary, secondary] : [primary],
    recategorised,
    fetchedAt,
    loose: new Set((ev.markets ?? []).filter((m: any) => !(m.pricing?.buyYesPriceUsd - (m.pricing?.sellYesPriceUsd ?? 0) <= MAX_GAP)).map((m: any) => m.marketId)),
  };
}

/** Sports events by league code, the busiest first. Each event once. */
function leagueTotals(events: GEvent[]): Record<string, { events: number; volume24hUsd: number }> {
  const by = new Map<string, { events: number; volume24hUsd: number }>();
  for (const e of events) {
    if (e.category !== "sports" || !e.league) continue;
    const b = by.get(e.league) ?? { events: 0, volume24hUsd: 0 };
    b.events++;
    b.volume24hUsd += e.volume24hUsd;
    by.set(e.league, b);
  }
  return Object.fromEntries([...by].sort((a, b) => b[1].volume24hUsd - a[1].volume24hUsd || a[0].localeCompare(b[0])).map(([k, v]) => [k, { events: v.events, volume24hUsd: round2(v.volume24hUsd) }]));
}

export type Snapshot = { globe: GlobeFile; countries: Record<string, CountryFile>; missingCentre: string[] };

/** Aggregate selected events into the globe data and one full event list per country. */
export function buildSnapshot(selected: GEvent[], pulledAt: string): Snapshot {
  const generatedAt = new Date().toISOString();
  const byCountry = new Map<string, GEvent[]>();
  for (const e of selected)
    for (const c of e.countries) {
      const list = byCountry.get(c);
      if (list) list.push(e);
      else byCountry.set(c, [e]);
    }

  const missingCentre: string[] = [];
  const rows = [...byCountry].map(([code, evs]) => {
    const centre = COUNTRY_CENTRES[code];
    if (!centre) missingCentre.push(code);
    const byCategory: Record<string, { events: number; volume24hUsd: number }> = {};
    for (const e of evs) {
      const b = (byCategory[e.category] ??= { events: 0, volume24hUsd: 0 });
      b.events++;
      b.volume24hUsd += e.volume24hUsd;
    }
    for (const b of Object.values(byCategory)) b.volume24hUsd = round2(b.volume24hUsd);
    const byLeague = leagueTotals(evs);
    const volume = evs.reduce((n, e) => n + e.volume24hUsd, 0);
    const sorted = [...evs].sort(byVolume);
    return {
      volume,
      sorted,
      country: {
        code,
        name: centre?.name ?? code,
        lat: centre?.lat ?? null,
        lng: centre?.lng ?? null,
        ccn3: centre?.ccn3 ?? null, // ISO numeric, matches world-atlas feature ids (for tinting the country)
        activeEvents: evs.length,
        volume24hUsd: round2(volume),
        byCategory: Object.fromEntries(Object.entries(byCategory).sort((a, b) => b[1].volume24hUsd - a[1].volume24hUsd || a[0].localeCompare(b[0]))),
        ...(Object.keys(byLeague).length && { byLeague }),
        topEvents: sorted.slice(0, TOP_EVENTS).map((e) => eventOut(e, TOP_MARKETS)),
      } as GlobeFile["countries"][number],
    };
  });
  rows.sort((a, b) => b.volume - a.volume || a.country.code.localeCompare(b.country.code));

  // Per-category totals with each event counted once (per-country byCategory counts two-country events twice).
  const totals = new Map<string, { events: number; volume24hUsd: number }>();
  for (const e of selected) {
    const b = totals.get(e.category) ?? { events: 0, volume24hUsd: 0 };
    b.events++;
    b.volume24hUsd += e.volume24hUsd;
    totals.set(e.category, b);
  }
  const globe: GlobeFile = {
    generatedAt,
    pulledAt,
    source: "jupiter-polymarket",
    totals: {
      activeEvents: selected.length,
      countries: rows.length,
      volume24hUsd: round2(selected.reduce((n, e) => n + e.volume24hUsd, 0)),
      byCategory: Object.fromEntries(
        [...totals].sort((a, b) => a[0].localeCompare(b[0])).map(([k, v]) => [k, { events: v.events, volume24hUsd: round2(v.volume24hUsd) }]),
      ),
      byLeague: leagueTotals(selected),
    },
    categories: [...new Set(selected.map((e) => e.category))].sort(),
    countries: rows.map((r) => r.country),
  };
  const countries: Snapshot["countries"] = {};
  for (const { country: c, sorted } of rows)
    countries[c.code] = {
      generatedAt,
      pulledAt,
      code: c.code,
      name: c.name,
      activeEvents: c.activeEvents,
      volume24hUsd: c.volume24hUsd,
      events: sorted.map((e) => eventOut(e)),
    };
  return { globe, countries, missingCentre };
}
