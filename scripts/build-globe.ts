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
import { readFile, stat, writeFile } from "node:fs/promises";
import { findPlaces, isMultiLegJupiter, jupiterTagInput, mulberry32, readJupiter, sample, tagEvent } from "./coverage.ts";
import { COUNTRY_CENTRES } from "./country-centres.ts";

const EVENTS_FILE = "data/jupiter-events.json";
const TAGGED_FILE = "data/jupiter-tagged.json";
const OUT = "data/globe.json";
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

// Strongest country in the title other than the primary: most mentions, then earliest mention, then code.
function secondaryFromTitle(title: string, primary: string): string | null {
  const byCode = new Map<string, { n: number; first: number }>();
  for (const h of findPlaces(title)) {
    if (h.code === primary) continue;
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

function topMarkets(ev: any) {
  return (ev.markets ?? [])
    .filter((m: any) => m.status === "open" && m.pricing?.buyYesPriceUsd != null)
    .sort((a: any, b: any) => b.pricing.buyYesPriceUsd - a.pricing.buyYesPriceUsd)
    .slice(0, TOP_MARKETS)
    .map((m: any) => ({
      marketId: m.marketId,
      title: m.title,
      yesPriceUsd: round3(microToUsd(m.pricing.buyYesPriceUsd)),
      noPriceUsd: m.pricing.buyNoPriceUsd == null ? null : round3(microToUsd(m.pricing.buyNoPriceUsd)),
    }));
}

type GEvent = {
  eventId: string; title: string; category: string; volume24hUsd: number; closeTime: string | null;
  markets: ReturnType<typeof topMarkets>; countries: string[]; recategorised: string;
};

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
      markets: topMarkets(ev),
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
    return {
      code,
      name: centre?.name ?? code,
      lat: centre?.lat ?? null,
      lng: centre?.lng ?? null,
      activeEvents: evs.length,
      volume24hUsd: round2(volume),
      _volumeRaw: volume,
      byCategory: Object.fromEntries(Object.entries(byCategory).sort((a, b) => b[1].volume24hUsd - a[1].volume24hUsd || a[0].localeCompare(b[0]))),
      topEvents: [...evs]
        .sort((a, b) => b.volume24hUsd - a.volume24hUsd || a.eventId.localeCompare(b.eventId))
        .slice(0, TOP_EVENTS)
        .map((e) => ({
          eventId: e.eventId,
          title: e.title,
          category: e.category,
          volume24hUsd: round2(e.volume24hUsd),
          closeTime: e.closeTime,
          markets: e.markets,
        })),
    };
  });
  countries.sort((a, b) => b._volumeRaw - a._volumeRaw || a.code.localeCompare(b.code));

  const totalVolume = selected.reduce((n, e) => n + e.volume24hUsd, 0);
  const globe = {
    generatedAt: new Date().toISOString(),
    source: "jupiter-polymarket",
    totals: { activeEvents: selected.length, countries: countries.length, volume24hUsd: round2(totalVolume) },
    categories: [...new Set(selected.map((e) => e.category))].sort(),
    countries: countries.map(({ _volumeRaw, ...c }) => c),
  };
  await writeFile(OUT, JSON.stringify(globe));
  const size = (await stat(OUT)).size;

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

main().catch((err) => {
  console.error(err instanceof Error ? err.stack ?? err.message : err);
  process.exit(1);
});
