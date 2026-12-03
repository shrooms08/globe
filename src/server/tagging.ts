// Country tagging: dictionary matching and scoring, shared by the npm scripts and the live server.
// (Moved unchanged from scripts/coverage.ts.)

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

export const kalshiTagInput = (ev: any, series: any): TagInput => ({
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

// Same rules mapped onto Jupiter fields (eventId/series in place of Kalshi tickers).
export function isMultiLegJupiter(ev: any): string | null {
  if (/COMBO/i.test(ev.eventId) || /COMBO/i.test(ev.metadata?.series ?? "")) return "id/series contains COMBO";
  if (/[×]/.test(ev.metadata?.title ?? "")) return "title contains ×";
  if (/\b(combo|parlay)\b/i.test(`${ev.metadata?.title} ${ev.metadata?.subtitle}`)) return "title mentions combo/parlay";
  if ((ev.markets ?? []).some((m: any) => /^KXMVE/i.test(m.marketId))) return "multivariate (KXMVE) market";
  return null;
}
