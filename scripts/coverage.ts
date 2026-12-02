// Reads data/events.json, assigns each event zero or one country code (ISO 3166-1 alpha-2,
// plus "EU"; "NONE" when no place), writes data/tagged.json and prints the coverage report.

import { readFile, writeFile } from "node:fs/promises";
import { buildDictionary, CASE_SENSITIVE, US_TAGS, type Entry } from "./dictionary.ts";

// ---------- text matching ----------

const normalize = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").replace(/[‘’ʼ]/g, "'");
const tokenize = (s: string) => normalize(s).split(/[^\p{L}\p{N}&]+/u).filter(Boolean);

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

type Hit = { code: string; term: string; pos: number };

function findPlaces(text: string): Hit[] {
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

function tagEvent(ev: any, series: any) {
  const fields: Record<Field, Hit[]> = {
    title: findPlaces(ev.title ?? ""),
    subtitle: findPlaces(ev.sub_title ?? ""),
    tags: [],
    category: [],
    markets: [],
  };
  for (const t of series?.tags ?? []) {
    fields.tags.push(...findPlaces(t));
    if (US_TAGS.has(t)) fields.tags.push({ code: "US", term: `tag:${t}`, pos: 0 });
  }
  for (const c of new Set([ev.category, series?.category, ...(series?.categories ?? [])].filter(Boolean)))
    fields.category.push(...findPlaces(c));
  // Market titles: a code counts only if it appears in at least half of the event's distinct
  // market titles, so a single candidate/option name (e.g. a person called "Jordan") can't decide.
  const marketTitles = [...new Set<string>((ev.markets ?? []).map((m: any) => m.title).filter(Boolean))];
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

function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function sample<T>(arr: T[], n: number, rand: () => number): T[] {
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

// ---------- main ----------

async function main() {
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
    const r = tagEvent(ev, seriesMap[ev.series_ticker]);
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

main().catch((err) => {
  console.error(err instanceof Error ? err.stack ?? err.message : err);
  process.exit(1);
});
