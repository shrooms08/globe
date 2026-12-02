// Reads data/events.json, assigns each event zero or one country code (ISO 3166-1 alpha-2,
// plus "EU"; "NONE" when no place), writes data/tagged.json and prints the coverage report.
// With --source=jupiter it does the same for data/jupiter-events.json (see mainJupiter below).

import { createReadStream } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { buildDictionary, CASE_SENSITIVE, US_TAGS, type Entry } from "./dictionary.ts";

// ---------- text matching ----------

const normalize = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").replace(/[‘’ʼ]/g, "'");
export const tokenize = (s: string) => normalize(s).split(/[^\p{L}\p{N}&]+/u).filter(Boolean);

const csMap = new Map<string, Entry>(); // exact-case keys (acronyms etc.)
const ciMap = new Map<string, Entry>(); // lower-case keys
let MAX_N = 1;
for (const e of buildDictionary()) {
  const toks = tokenize(e.term);
  if (!toks.length) continue;
  MAX_N = Math.max(MAX_N, toks.length);
  const key = toks.join(" ");
  if (CASE_SENSITIVE.has(e.term)) csMap.set(key, e);
  else ciMap.set(key.toLowerCase(), e);
}

export type Hit = { code: string; term: string; pos: number };

export function findPlaces(text: string): Hit[] {
  const toks = tokenize(text);
  const hits: Hit[] = [];
  for (let i = 0; i < toks.length; ) {
    let matched = 0;
    for (let n = Math.min(MAX_N, toks.length - i); n >= 1; n--) {
      const key = toks.slice(i, i + n).join(" ");
      const e = csMap.get(key) ?? ciMap.get(key.toLowerCase());
      if (e) {
        if (e.code) hits.push({ code: e.code, term: e.term, pos: i });
        matched = n;
        break;
      }
    }
    i += matched || 1;
  }
  return hits;
}

// ---------- scoring ----------

const WEIGHTS = { title: 4, subtitle: 2, tags: 2, category: 1, markets: 1 } as const;
type Field = keyof typeof WEIGHTS;
const MARKET_SHARE = 0.5;

// Source-neutral input to the tagger. Each source maps its own fields onto this shape.
export type TagInput = { title: string; subtitle: string; tags: string[]; categories: string[]; marketTitles: string[] };

const kalshiTagInput = (ev: any, series: any): TagInput => ({
  title: ev.title ?? "",
  subtitle: ev.sub_title ?? "",
  tags: series?.tags ?? [],
  categories: [ev.category, series?.category, ...(series?.categories ?? [])],
  marketTitles: (ev.markets ?? []).map((m: any) => m.title),
});

// Jupiter: title/subtitle live in event.metadata; tags and category/subcategory are on the event.
export const jupiterTagInput = (ev: any): TagInput => ({
  title: ev.metadata?.title ?? "",
  subtitle: ev.metadata?.subtitle ?? "",
  tags: ev.tags ?? [],
  categories: [ev.category, ev.subcategory],
  marketTitles: (ev.markets ?? []).map((m: any) => m.title),
});

export function tagEvent(input: TagInput) {
  const fields: Record<Field, Hit[]> = {
    title: findPlaces(input.title),
    subtitle: findPlaces(input.subtitle),
    tags: [],
    category: [],
    markets: [],
  };
  for (const t of input.tags) {
    fields.tags.push(...findPlaces(t));
    if (US_TAGS.has(t)) fields.tags.push({ code: "US", term: `tag:${t}`, pos: 0 });
  }
  for (const c of new Set(input.categories.filter(Boolean)))
    fields.category.push(...findPlaces(c));
  // Market titles: a code counts only if it appears in at least half of the event's distinct
  // market titles, so a single candidate/option name (e.g. a person called "Jordan") can't decide.
  const marketTitles = [...new Set<string>(input.marketTitles.filter(Boolean))];
  const perCode = new Map<string, { n: number; hits: Hit[] }>();
  for (const mt of marketTitles) {
    const hits = findPlaces(mt);
    for (const code of new Set(hits.map((h) => h.code))) {
      const rec = perCode.get(code) ?? { n: 0, hits: [] };
      rec.n++;
      rec.hits.push(...hits.filter((h) => h.code === code));
      perCode.set(code, rec);
    }
  }
  for (const rec of perCode.values())
    if (rec.n / marketTitles.length >= MARKET_SHARE) fields.markets.push(...rec.hits);

  // Each code scores a field's weight once per field it appears in.
  const score = new Map<string, number>();
  const support = new Map<string, string[]>();
  for (const f of Object.keys(fields) as Field[]) {
    const seen = new Set<string>();
    for (const h of fields[f]) {
      if (!seen.has(h.code)) {
        seen.add(h.code);
        score.set(h.code, (score.get(h.code) ?? 0) + WEIGHTS[f]);
      }
      const s = support.get(h.code) ?? [];
      const label = `${f}:${h.term}`;
      if (!s.includes(label) && s.length < 6) s.push(label);
      support.set(h.code, s);
    }
  }
  if (score.size === 0) return { country: "NONE", matchedOn: "" };

  const best = Math.max(...score.values());
  let leaders = [...score.keys()].filter((c) => score.get(c) === best);
  if (leaders.length > 1) {
    // Tie-break: earliest mention in the title, then in the subtitle; otherwise ambiguous.
    for (const f of ["title", "subtitle"] as const) {
      const first = fields[f].find((h) => leaders.includes(h.code));
      if (first) { leaders = [first.code]; break; }
    }
  }
  if (leaders.length > 1) {
    return { country: "NONE", matchedOn: `ambiguous tie (${best}): ${leaders.sort().join(",")}` };
  }
  const code = leaders[0];
  return { country: code, matchedOn: support.get(code)!.join("; ") };
}

// ---------- multi-leg / parlay detection ----------
// GET /events already excludes Kalshi multivariate (parlay) events. What remains are curated
// cross-product "combo" events. Identified by: "COMBO" in the event/series ticker, a "×" in the
// title, the word combo/parlay in title/subtitle, or a market ticker in the KXMVE (multivariate) family.
function isMultiLeg(ev: any): string | null {
  if (/COMBO/i.test(ev.event_ticker) || /COMBO/i.test(ev.series_ticker)) return "ticker contains COMBO";
  if (/[×]/.test(ev.title ?? "")) return "title contains ×";
  if (/\b(combo|parlay)\b/i.test(`${ev.title} ${ev.sub_title}`)) return "title mentions combo/parlay";
  if ((ev.markets ?? []).some((m: any) => /^KXMVE/i.test(m.ticker))) return "multivariate (KXMVE) market";
  return null;
}

// ---------- report helpers ----------

export function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function sample<T>(arr: T[], n: number, rand: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, n);
}
const pct = (a: number, b: number) => (b ? ((100 * a) / b).toFixed(1) : "0.0");
const countBy = <T>(arr: T[], key: (x: T) => string) => {
  const m = new Map<string, number>();
  for (const x of arr) m.set(key(x), (m.get(key(x)) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};

// Same rules mapped onto Jupiter fields (eventId/series in place of Kalshi tickers).
export function isMultiLegJupiter(ev: any): string | null {
  if (/COMBO/i.test(ev.eventId) || /COMBO/i.test(ev.metadata?.series ?? "")) return "id/series contains COMBO";
  if (/[×]/.test(ev.metadata?.title ?? "")) return "title contains ×";
  if (/\b(combo|parlay)\b/i.test(`${ev.metadata?.title} ${ev.metadata?.subtitle}`)) return "title mentions combo/parlay";
  if ((ev.markets ?? []).some((m: any) => /^KXMVE/i.test(m.marketId))) return "multivariate (KXMVE) market";
  return null;
}

// ---------- main ----------

async function main() {
  if (process.argv.includes("--source=jupiter")) return mainJupiter();
  const data = JSON.parse(await readFile("data/events.json", "utf8"));
  const seriesMap = data.series ?? {};
  const categoryOf = (ev: any) => ev.category ?? seriesMap[ev.series_ticker]?.category ?? "Unknown";

  const included: any[] = [];
  const excluded: { eventTicker: string; title: string; reason: string }[] = [];
  for (const ev of data.events) {
    const reason = isMultiLeg(ev);
    if (reason) excluded.push({ eventTicker: ev.event_ticker, title: ev.title, reason });
    else included.push(ev);
  }

  const tagged = included.map((ev) => {
    const r = tagEvent(kalshiTagInput(ev, seriesMap[ev.series_ticker]));
    return { eventTicker: ev.event_ticker, title: ev.title, category: categoryOf(ev), country: r.country, matchedOn: r.matchedOn };
  });
  await writeFile("data/tagged.json", JSON.stringify(tagged, null, 1));
  await writeFile("data/excluded-multileg.json", JSON.stringify(excluded, null, 1));

  const totalMarkets = included.reduce((n, e) => n + (e.markets?.length ?? 0), 0);
  const withCountry = tagged.filter((t) => t.country !== "NONE");
  const nonSports = tagged.filter((t) => t.category !== "Sports");
  const nonSportsTagged = nonSports.filter((t) => t.country !== "NONE");
  const countries = countBy(withCountry, (t) => t.country);
  const marketKeys = new Set<string>();
  for (const e of included) for (const m of e.markets ?? []) for (const k of Object.keys(m)) marketKeys.add(k);
  const rand = mulberry32(20261202);

  const lines = [
    `SOURCE: ${data.source}`,
    `TOTAL EVENTS: ${tagged.length}`,
    `TOTAL MARKETS: ${totalMarkets}`,
    `CATEGORIES: ${countBy(tagged, (t) => t.category).map(([k, v]) => `${k}: ${v}`).join(", ")}`,
    `COVERAGE: ${withCountry.length} of ${tagged.length} events (${pct(withCountry.length, tagged.length)}%)`,
    `COVERAGE EXCLUDING SPORTS: ${nonSportsTagged.length} of ${nonSports.length} non-sports events (${pct(nonSportsTagged.length, nonSports.length)}%)`,
    `TOP 15 COUNTRIES: ${countries.slice(0, 15).map(([k, v]) => `${k}: ${v}`).join(", ")}`,
    `COUNTRIES WITH AT LEAST 1 EVENT: ${countries.length}`,
    `20 RANDOM "NONE" TITLES:`,
    ...sample(tagged.filter((t) => t.country === "NONE"), 20, rand).map((t) => t.title),
    `20 RANDOM TAGGED TITLES WITH THEIR COUNTRY:`,
    ...sample(withCountry, 20, rand).map((t) => `${t.country}  ${t.title}`),
    `FIELDS AVAILABLE PER MARKET: ${[...marketKeys].sort().join(", ")}`,
  ];
  console.log(lines.join("\n"));

  console.log(
    `\nNOTES:\n` +
      `- Pull: ${data.eventCount} events / ${data.marketCount} markets fetched at ${data.fetchedAt} ` +
      `(${data.complete ? "complete" : `INCOMPLETE: ${data.stopReason}`}).\n` +
      `- Excluded ${excluded.length} multi-leg/combo events (${countBy(excluded, (e) => e.reason).map(([k, v]) => `${k}: ${v}`).join(", ")}); list in data/excluded-multileg.json.\n` +
      `- NONE includes ${tagged.filter((t) => t.matchedOn.startsWith("ambiguous")).length} events whose top countries tied with no title/subtitle tie-break.\n` +
      `- All countries (${countries.length}): ${countries.map(([k, v]) => `${k}:${v}`).join(" ")}`,
  );
}

// ---------- Jupiter mode (npm run coverage:jupiter) ----------
// Reads data/jupiter-events.json (one event per line, see scripts/pull-jupiter.ts), tags every event
// with the same dictionary and rules as above, writes data/jupiter-tagged.json and prints one report
// per provider plus a combined one. ACTIVE = event.volume24hr > 0 (micro USD; there is no per-market
// 24h field). pricing.volume is not used anywhere.

// Split on "\n" only: node:readline also breaks on U+2028/U+2029, which appear inside some titles.
async function* lines(path: string) {
  let buf = "";
  for await (const chunk of createReadStream(path, { encoding: "utf8" })) {
    buf += chunk;
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      yield buf.slice(0, i);
      buf = buf.slice(i + 1);
    }
  }
  if (buf) yield buf;
}

export async function readJupiter(path: string): Promise<{ meta: any; events: any[] }> {
  let meta: any = null;
  const events: any[] = [];
  for await (const line of lines(path)) {
    if (meta === null) {
      meta = JSON.parse(line.replace(/,"events":\[$/, "}")).meta;
      continue;
    }
    if (line === "]}") break;
    events.push(JSON.parse(line.replace(/,$/, "")));
  }
  if (meta === null) throw new Error(`${path}: empty file`);
  if (events.length !== meta.eventCount) throw new Error(`${path}: read ${events.length} events, meta says ${meta.eventCount}`);
  return { meta, events };
}

// Kalshi overlap: Jupiter's kalshi ids are Kalshi tickers, sometimes without the newer "KX" prefix.
// An event overlaps if its eventId or any of its marketIds equals a ticker in data/events.json,
// directly or with "KX" prepended.
async function kalshiIndex() {
  const data = JSON.parse(await readFile("data/events.json", "utf8"));
  const events = new Set<string>();
  const markets = new Set<string>();
  for (const ev of data.events) {
    events.add(ev.event_ticker);
    for (const m of ev.markets ?? []) markets.add(m.ticker);
  }
  return { events, markets, fetchedAt: data.fetchedAt as string };
}

function kalshiMatch(ev: any, idx: { events: Set<string>; markets: Set<string> }): string | null {
  if (idx.events.has(ev.eventId)) return "eventId = event_ticker";
  if (idx.events.has(`KX${ev.eventId}`)) return "KX+eventId = event_ticker";
  const ms: string[] = (ev.markets ?? []).map((m: any) => m.marketId);
  if (ms.some((id) => idx.markets.has(id))) return "marketId = market ticker";
  if (ms.some((id) => idx.markets.has(`KX${id}`))) return "KX+marketId = market ticker";
  return null;
}

type JRow = {
  eventId: string; provider: string; title: string; category: string; country: string; matchedOn: string;
  active: boolean; volume24hUsd: number; markets: number; openMarkets: number; kalshiMatch: string | null;
};

const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const kv = (pairs: [string, number][], fmt: (n: number) => string = String) =>
  pairs.map(([k, v]) => `${k}: ${fmt(v)}`).join(", ") || "(none)";

function jupiterReport(label: string, rows: JRow[], meta: any, excludedN: number, seed: number, overlapLine: string) {
  const rand = mulberry32(seed);
  const withCountry = rows.filter((t) => t.country !== "NONE");
  const nonSports = rows.filter((t) => t.category.toLowerCase() !== "sports");
  const nonSportsTagged = nonSports.filter((t) => t.country !== "NONE");
  const active = rows.filter((t) => t.active);
  const activeTagged = active.filter((t) => t.country !== "NONE");
  const countries = countBy(withCountry, (t) => t.country);
  const activeCountries = countBy(activeTagged, (t) => t.country);
  const volByCountry = new Map<string, number>();
  for (const t of activeTagged) volByCountry.set(t.country, (volByCountry.get(t.country) ?? 0) + t.volume24hUsd);
  const topVol = [...volByCountry.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const providers = label === "combined" ? meta.providers : [label];
  const capNotes = providers
    .map((p: string) => meta.perProvider[p])
    .filter((p: any) => p.stopReason.startsWith("HIT"));

  return [
    `===== ${label.toUpperCase()} =====`,
    `SOURCE: jupiter (${label})`,
    `TRADING STATUS: ${JSON.stringify(meta.tradingStatus)}`,
    `TOTAL EVENTS: ${rows.length}`,
    `TOTAL MARKETS: ${rows.reduce((n, t) => n + t.markets, 0)} (${rows.reduce((n, t) => n + t.openMarkets, 0)} open)`,
    ...(label === "combined" ? [`BY PROVIDER: ${kv(countBy(rows, (t) => t.provider))}`] : []),
    `CATEGORIES: ${kv(countBy(rows, (t) => t.category))}`,
    `COVERAGE: ${withCountry.length} of ${rows.length} events (${pct(withCountry.length, rows.length)}%)`,
    `COVERAGE EXCLUDING SPORTS: ${nonSportsTagged.length} of ${nonSports.length} non-sports events (${pct(nonSportsTagged.length, nonSports.length)}%)`,
    `TOP 15 COUNTRIES: ${kv(countries.slice(0, 15))}`,
    `COUNTRIES WITH AT LEAST 1 EVENT: ${countries.length}`,
    `OPEN EVENTS vs ACTIVE EVENTS: ${rows.length} vs ${active.length}`,
    `ACTIVE COVERAGE: ${activeTagged.length} of ${active.length} events (${pct(activeTagged.length, active.length)}%)`,
    `TOP 20 COUNTRIES BY ACTIVE EVENTS: ${kv(activeCountries.slice(0, 20))}`,
    `COUNTRIES WITH AT LEAST 1 ACTIVE EVENT: ${activeCountries.length}`,
    `TOP 20 COUNTRIES BY 24H VOLUME: ${kv(topVol.slice(0, 20), usd)}`,
    `OVERLAP WITH EXISTING KALSHI DATA: ${overlapLine}`,
    `20 RANDOM "NONE" TITLES:`,
    ...sample(rows.filter((t) => t.country === "NONE"), 20, rand).map((t) => t.title),
    `20 RANDOM TAGGED TITLES WITH THEIR COUNTRY:`,
    ...sample(withCountry, 20, rand).map((t) => `${t.country}  ${t.title}`),
    `15 RANDOM ACTIVE NON-US TAGGED TITLES WITH COUNTRY:`,
    ...sample(activeTagged.filter((t) => t.country !== "US"), 15, rand).map((t) => `${t.country}  ${t.title}`),
    `15 RANDOM ACTIVE "NONE" TITLES:`,
    ...sample(active.filter((t) => t.country === "NONE"), 15, rand).map((t) => t.title),
    `FIELDS AVAILABLE PER EVENT: ${[...meta.eventFields, ...meta.metadataFields.map((k: string) => `metadata.${k}`)].join(", ")}`,
    `FIELDS AVAILABLE PER MARKET: ${[...meta.marketFields, ...meta.pricingFields.map((k: string) => `pricing.${k}`)].join(", ")}`,
    `NOTES:`,
    `- ACTIVE = event.volume24hr > 0 (event-level, micro USD); markets carry no 24h volume field. pricing.volume not used.`,
    `- Excluded ${excludedN} multi-leg/combo events before tagging.`,
    `- NONE includes ${rows.filter((t) => t.matchedOn.startsWith("ambiguous")).length} ambiguous ties.`,
    ...capNotes.map(() => `- 300-PAGE CAP HIT: more events existed than were pulled.`),
    `- All countries (${countries.length}): ${countries.map(([k, v]) => `${k}:${v}`).join(" ")}`,
    "",
  ].join("\n");
}

async function mainJupiter() {
  const { meta, events } = await readJupiter("data/jupiter-events.json");
  const idx = await kalshiIndex();

  const excluded: { eventId: string; provider: string; title: string; reason: string }[] = [];
  const rows: JRow[] = [];
  for (const ev of events) {
    const reason = isMultiLegJupiter(ev);
    if (reason) {
      excluded.push({ eventId: ev.eventId, provider: ev.provider, title: ev.metadata?.title, reason });
      continue;
    }
    const r = tagEvent(jupiterTagInput(ev));
    const vol24 = Number(ev.volume24hr ?? 0) / 1e6;
    rows.push({
      eventId: ev.eventId,
      provider: ev.provider,
      title: ev.metadata?.title ?? "",
      category: ev.category || "Unknown",
      country: r.country,
      matchedOn: r.matchedOn,
      active: vol24 > 0,
      volume24hUsd: vol24,
      markets: ev.markets?.length ?? 0,
      openMarkets: (ev.markets ?? []).filter((m: any) => m.status === "open").length,
      kalshiMatch: ev.provider === "kalshi" ? kalshiMatch(ev, idx) : null,
    });
  }
  await writeFile("data/jupiter-tagged.json", JSON.stringify(rows, null, 1));
  await writeFile("data/jupiter-excluded-multileg.json", JSON.stringify(excluded, null, 1));

  const overlap = (subset: JRow[], label: string) => {
    if (label === "polymarket")
      return "cannot match: Polymarket is a different venue with its own ids (POLY-<n>); no shared identifier with Kalshi tickers";
    const k = subset.filter((t) => t.provider === "kalshi");
    const hit = k.filter((t) => t.kalshiMatch);
    const how = countBy(hit, (t) => t.kalshiMatch!);
    return (
      `${hit.length} events (${hit.length} of ${k.length} Jupiter kalshi events; matched by ${kv(how)}; ` +
      `Kalshi data pulled ${idx.fetchedAt}` + (label === "combined" ? "; polymarket events cannot match" : "") + ")"
    );
  };

  const out: string[] = [];
  meta.providers.forEach((p: string, i: number) => {
    const sub = rows.filter((t) => t.provider === p);
    out.push(jupiterReport(p, sub, meta, excluded.filter((e) => e.provider === p).length, 20261202 + i, overlap(sub, p)));
  });
  out.push(jupiterReport("combined", rows, meta, excluded.length, 20261202 + 99, overlap(rows, "combined")));
  out.push(
    `PULL: ${meta.eventCount} open events fetched ${meta.fetchedAt} in ${meta.durationSeconds}s; ` +
      `per provider ${JSON.stringify(meta.perProvider)}; requests ${JSON.stringify(meta.requestStats)}; ` +
      `market fields dropped from saved file: ${meta.droppedMarketFields.join(", ")}.`,
  );
  const text = out.join("\n");
  await writeFile("data/jupiter-report.txt", text + "\n");
  console.log(text);
}

// Run only when executed directly (npm run coverage / coverage:jupiter), not when imported
// by other scripts (e.g. build-globe.ts) for the tagging functions above.
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.stack ?? err.message : err);
    process.exit(1);
  });
}
