// Builds data/globe.json, the slim per-country file for the globe, from the Jupiter pull.
// Inputs (read only): data/jupiter-events.json, data/jupiter-tagged.json. No network calls.
//
// Selection: provider polymarket, active (event volume24hr > 0), not multi-leg, tagged country != NONE.
// Countries per event: primary = existing tag from data/jupiter-tagged.json; secondary = the strongest
// different country found in the event TITLE alone (same dictionary/matcher as coverage.ts). Max two.
// An event counts toward each of its countries; grand totals count it once.
// Categories: lower-cased; "climate & science" -> "weather"; titles starting with "Highest temperature",
// "Lowest temperature" or "Precipitation" -> "weather".

import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { findPlaces, isMultiLegJupiter, jupiterTagInput, mulberry32, readJupiter, sample, tagEvent, tokenize } from "./coverage.ts";
import { COUNTRY_CENTRES } from "./country-centres.ts";

const EVENTS_FILE = "data/jupiter-events.json";
const TAGGED_FILE = "data/jupiter-tagged.json";
const OUT = "data/globe.json";
const PUBLIC_OUT = "public/globe.json";
const COUNTRY_DIR = "public/countries";
const PROVIDER = "polymarket";
const TOP_EVENTS = 8;
const TOP_MARKETS = 3;
const CHECK_UNCHANGED = ["data/events.json", "data/tagged.json", "data/excluded-multileg.json", "data/jupiter-tagged.json"];
const WEATHER_TITLE = /^(Highest temperature|Lowest temperature|Precipitation)/;

const round2 = (n: number) => Math.round(n * 100) / 100;
const round3 = (n: number) => Math.round(n * 1000) / 1000;
const microToUsd = (v: unknown) => Number(v ?? 0) / 1e6;

async function sha256(path: string): Promise<string> {
  const h = createHash("sha256");
  for await (const chunk of createReadStream(path)) h.update(chunk);
  return h.digest("hex");
}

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
function openMarkets(ev: any) {
  return (ev.markets ?? [])
    .filter((m: any) => m.status === "open" && m.pricing?.buyYesPriceUsd != null)
    .sort((a: any, b: any) => b.pricing.buyYesPriceUsd - a.pricing.buyYesPriceUsd || String(a.marketId).localeCompare(String(b.marketId)))
    .map((m: any) => ({
      marketId: m.marketId,
      title: m.title,
      yesPriceUsd: round3(microToUsd(m.pricing.buyYesPriceUsd)),
      noPriceUsd: m.pricing.buyNoPriceUsd == null ? null : round3(microToUsd(m.pricing.buyNoPriceUsd)),
    }));
}

type GEvent = {
  eventId: string; title: string; category: string; volume24hUsd: number; closeTime: string | null;
  markets: ReturnType<typeof openMarkets>; countries: string[]; recategorised: string;
};

/** Event shape shared by globe.json topEvents (top 3 markets) and countries/<CODE>.json (all open markets). */
const eventOut = (e: GEvent, marketLimit?: number) => ({
  eventId: e.eventId,
  title: e.title,
  category: e.category,
  volume24hUsd: round2(e.volume24hUsd),
  closeTime: e.closeTime,
  openMarkets: e.markets.length,
  markets: marketLimit ? e.markets.slice(0, marketLimit) : e.markets,
});
const byVolume = (a: GEvent, b: GEvent) => b.volume24hUsd - a.volume24hUsd || a.eventId.localeCompare(b.eventId);

async function main() {
  const hashesBefore = await Promise.all(CHECK_UNCHANGED.map(sha256));

  const { events } = await readJupiter(EVENTS_FILE);
  const taggedRows: any[] = JSON.parse(await readFile(TAGGED_FILE, "utf8"));
  const tagged = new Map(taggedRows.map((r) => [`${r.provider}|${r.eventId}`, r]));

  const selected: GEvent[] = [];
  for (const ev of events) {
    if (ev.provider !== PROVIDER) continue;
    if (isMultiLegJupiter(ev)) continue;
    const row = tagged.get(`${ev.provider}|${ev.eventId}`);
    if (!row) throw new Error(`${ev.provider} event ${ev.eventId} is not multi-leg but missing from ${TAGGED_FILE}`);
    const vol = microToUsd(ev.volume24hr);
    if (!(vol > 0)) continue;
    if (row.country === "NONE") continue;
    // Consistency check: the imported matcher must reproduce the stored tag.
    const again = tagEvent(jupiterTagInput(ev)).country;
    if (again !== row.country) throw new Error(`tag mismatch for ${ev.eventId}: stored ${row.country}, recomputed ${again}`);

    const title = ev.metadata?.title ?? "";
    const secondary = secondaryFromTitle(title, row.country);
    const { category, recategorised } = categoryOf(ev, title);
    selected.push({
      eventId: ev.eventId,
      title,
      category,
      volume24hUsd: vol,
      closeTime: closeTimeIso(ev),
      markets: openMarkets(ev),
      countries: secondary ? [row.country, secondary] : [row.country],
      recategorised,
    });
  }

  // Aggregate per country.
  const byCountry = new Map<string, GEvent[]>();
  for (const e of selected) for (const c of e.countries) byCountry.set(c, [...(byCountry.get(c) ?? []), e]);

  const missingCentre: string[] = [];
  const countries = [...byCountry].map(([code, evs]) => {
    const centre = COUNTRY_CENTRES[code];
    if (!centre) missingCentre.push(code);
    const byCategory: Record<string, { events: number; volume24hUsd: number }> = {};
    for (const e of evs) {
      const b = (byCategory[e.category] ??= { events: 0, volume24hUsd: 0 });
      b.events++;
      b.volume24hUsd += e.volume24hUsd;
    }
    for (const b of Object.values(byCategory)) b.volume24hUsd = round2(b.volume24hUsd);
    const volume = evs.reduce((n, e) => n + e.volume24hUsd, 0);
    const sorted = [...evs].sort(byVolume);
    return {
      code,
      name: centre?.name ?? code,
      lat: centre?.lat ?? null,
      lng: centre?.lng ?? null,
      ccn3: centre?.ccn3 ?? null, // ISO numeric, matches world-atlas feature ids (for tinting the country)
      activeEvents: evs.length,
      volume24hUsd: round2(volume),
      _volumeRaw: volume,
      _events: sorted,
      byCategory: Object.fromEntries(Object.entries(byCategory).sort((a, b) => b[1].volume24hUsd - a[1].volume24hUsd || a[0].localeCompare(b[0]))),
      topEvents: sorted.slice(0, TOP_EVENTS).map((e) => eventOut(e, TOP_MARKETS)),
    };
  });
  countries.sort((a, b) => b._volumeRaw - a._volumeRaw || a.code.localeCompare(b.code));

  const totalVolume = selected.reduce((n, e) => n + e.volume24hUsd, 0);
  // Per-category totals with each event counted once (per-country byCategory counts two-country events twice).
  const byCategoryRaw = new Map<string, { events: number; volume24hUsd: number }>();
  for (const e of selected) {
    const b = byCategoryRaw.get(e.category) ?? { events: 0, volume24hUsd: 0 };
    b.events++;
    b.volume24hUsd += e.volume24hUsd;
    byCategoryRaw.set(e.category, b);
  }
  const totalsByCategory = Object.fromEntries(
    [...byCategoryRaw].sort((a, b) => a[0].localeCompare(b[0])).map(([k, v]) => [k, { events: v.events, volume24hUsd: round2(v.volume24hUsd) }]),
  );
  const globe = {
    generatedAt: new Date().toISOString(),
    source: "jupiter-polymarket",
    totals: { activeEvents: selected.length, countries: countries.length, volume24hUsd: round2(totalVolume), byCategory: totalsByCategory },
    categories: [...new Set(selected.map((e) => e.category))].sort(),
    countries: countries.map(({ _volumeRaw, _events, ...c }) => c),
  };
  await writeFile(OUT, JSON.stringify(globe));
  await mkdir("public", { recursive: true });
  await writeFile(PUBLIC_OUT, JSON.stringify(globe)); // served to the app at /globe.json
  const size = (await stat(OUT)).size;

  // One file per country: all of its active events (two-country events appear in both), all open markets,
  // highest 24h volume first. Served at /countries/<CODE>.json. Stale files from earlier builds are removed.
  await mkdir(COUNTRY_DIR, { recursive: true });
  const wanted = new Set(countries.map((c) => `${c.code}.json`));
  for (const f of await readdir(COUNTRY_DIR)) if (/^[A-Z]{2}\.json$/.test(f) && !wanted.has(f)) await unlink(`${COUNTRY_DIR}/${f}`);
  const countryFiles: { file: string; bytes: number }[] = [];
  for (const c of countries) {
    const body = JSON.stringify({
      generatedAt: globe.generatedAt,
      code: c.code,
      name: c.name,
      activeEvents: c.activeEvents,
      volume24hUsd: c.volume24hUsd,
      events: c._events.map((e) => eventOut(e)),
    });
    const file = `${COUNTRY_DIR}/${c.code}.json`;
    await writeFile(file, body);
    countryFiles.push({ file, bytes: Buffer.byteLength(body) });
  }
  const largest = [...countryFiles].sort((a, b) => b.bytes - a.bytes)[0];

  const hashesAfter = await Promise.all(CHECK_UNCHANGED.map(sha256));

  // ---------- report ----------
  const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
  const two = selected.filter((e) => e.countries.length === 2);
  const catCounts = new Map<string, number>();
  for (const e of selected) catCounts.set(e.category, (catCounts.get(e.category) ?? 0) + 1);
  const byEvents = [...countries].sort((a, b) => b.activeEvents - a.activeEvents || b._volumeRaw - a._volumeRaw);
  const noPrice = selected.filter((e) => e.markets.length === 0).length;
  const rand = mulberry32(20261202);

  console.log(
    [
      `GLOBE FILE: ${OUT}, ${(size / 1024).toFixed(1)} KB`,
      `COUNTRY FILES: ${countryFiles.length} files in ${COUNTRY_DIR}, ${(countryFiles.reduce((n, f) => n + f.bytes, 0) / 1024).toFixed(1)} KB total, largest ${largest.file} ${(largest.bytes / 1024).toFixed(1)} KB`,
      `ACTIVE TAGGED EVENTS: ${selected.length}   COUNTRIES: ${countries.length}   TOTAL 24H VOLUME: ${usd(totalVolume)}`,
      `TWO-COUNTRY EVENTS: ${two.length}`,
      `15 TWO-COUNTRY EXAMPLES:`,
      ...sample(two, 15, rand).map((e) => `${e.title} | ${e.countries[0]} | ${e.countries[1]}`),
      `RECATEGORISED TO WEATHER: ${selected.filter((e) => e.recategorised).length}`,
      `CATEGORIES: ${[...catCounts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k, v]) => `${k}: ${v}`).join(", ")}`,
      `TOP 20 BY ACTIVE EVENTS: ${byEvents.slice(0, 20).map((c) => `${c.code}: ${c.activeEvents}`).join(", ")}`,
      `TOP 20 BY 24H VOLUME: ${countries.slice(0, 20).map((c) => `${c.code}: ${usd(c._volumeRaw)}`).join(", ")}`,
      `COUNTRIES MISSING A CENTRE POINT: ${missingCentre.length ? missingCentre.join(", ") : "none"}`,
      `EVENTS WITH NO OPEN MARKET PRICE: ${noPrice}`,
      `EXISTING FILES UNCHANGED: ${CHECK_UNCHANGED.map((f, i) => `${f} ${hashesBefore[i] === hashesAfter[i] ? "yes" : "NO"}`).join(", ")}`,
    ].join("\n"),
  );
  const from = new Map<string, number>();
  for (const e of selected) if (e.recategorised) from.set(e.recategorised, (from.get(e.recategorised) ?? 0) + 1);
  console.log(`\n(recategorised to weather, by original category: ${[...from].map(([k, v]) => `${k}: ${v}`).join(", ")})`);
}

// Run only when executed directly (npm run build:globe), not when imported.
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.stack ?? err.message : err);
    process.exit(1);
  });
}
