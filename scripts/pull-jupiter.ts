// Pulls open prediction events (with nested markets) from Jupiter's Prediction API for the
// polymarket and kalshi providers and saves them to data/jupiter-events.json.
//
// Verified against developers.jup.ag/docs (Prediction section + OpenAPI spec) and real responses:
//   Base https://api.jup.ag/prediction/v1, auth header x-api-key.
//   GET /events?provider=<p>&category=all&includeMarkets=true&start=<s>&end=<e>
//   response: { data: Event[], pagination: { start, end, hasNext } }  (no `total`, despite the spec)
//   `end` is exclusive (start=0&end=100 returns 100 events); range max is 100 (400 otherwise).
//   provider defaults to polymarket; there is no "all providers" value, so we loop.
//   Markets nest as event.markets[]; 24h volume exists only at event level (event.volume24hr).
//   GET /trading-status -> { trading_active: boolean }
//
// Output is valid JSON written one event per line so it can be streamed back in at any size:
//   {"meta":{...},"events":[
//   {...event...},
//   ...
//   ]}
// Market rulesPrimary/rulesSecondary text is dropped (it is ~75% of the payload); the field names
// seen in the raw responses are recorded in meta.eventFields / meta.marketFields.

import { createWriteStream } from "node:fs";
import { mkdir, rename } from "node:fs/promises";

const BASE_URL = "https://api.jup.ag/prediction/v1";
const PROVIDERS = ["polymarket", "kalshi"] as const;
const PAGE_SIZE = 100;
const DELAY_MS = 1100;
const MAX_PAGES = 300;
const MAX_429_RETRIES = 5;
const MAX_5XX_RETRIES = 3;
const DROPPED_MARKET_FIELDS = ["rulesPrimary", "rulesSecondary"];
const OUT = "data/jupiter-events.json";

process.loadEnvFile(".env");
const API_KEY = process.env.JUPITER_API_KEY ?? "";
if (!API_KEY) throw new Error("JUPITER_API_KEY is empty or missing in .env");

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const stats = { requests: 0, http429: 0, http5xx: 0, waited429Ms: 0 };

// Never include the key in anything we print: errors carry only URL, status and body.
async function getJson(path: string): Promise<any> {
  let n429 = 0;
  let n5xx = 0;
  for (;;) {
    stats.requests++;
    const res = await fetch(`${BASE_URL}${path}`, { headers: { "x-api-key": API_KEY, accept: "application/json" } });
    if (res.ok) return res.json();
    const body = await res.text();
    if (res.status === 429 && n429 < MAX_429_RETRIES) {
      n429++;
      stats.http429++;
      const reset = Number(res.headers.get("x-ratelimit-reset"));
      const waitMs = reset ? Math.max(0, reset * 1000 - Date.now()) + 250 : 2000;
      stats.waited429Ms += waitMs;
      console.warn(`\nHTTP 429 on ${path}; waiting ${waitMs} ms until x-ratelimit-reset (retry ${n429}/${MAX_429_RETRIES})`);
      await sleep(waitMs);
      continue;
    }
    if (res.status >= 500 && n5xx < MAX_5XX_RETRIES) {
      n5xx++;
      stats.http5xx++;
      const waitMs = 2000 * 2 ** (n5xx - 1);
      console.warn(`\nHTTP ${res.status} on ${path}; retry ${n5xx}/${MAX_5XX_RETRIES} in ${waitMs} ms`);
      await sleep(waitMs);
      continue;
    }
    throw new Error(`GET ${BASE_URL}${path} failed: HTTP ${res.status}\n${body}`);
  }
}

const isOpenEvent = (ev: any) => (ev.markets ?? []).some((m: any) => m.status === "open");

async function main() {
  const started = Date.now();
  const eventFields = new Set<string>();
  const metadataFields = new Set<string>();
  const marketFields = new Set<string>();
  const pricingFields = new Set<string>();

  const tradingStatus = await getJson("/trading-status");
  console.log(`trading-status: ${JSON.stringify(tradingStatus)}`);

  const kept: any[] = [];
  const perProvider: Record<string, any> = {};

  for (const provider of PROVIDERS) {
    await sleep(DELAY_MS);
    const seen = new Set<string>();
    let start = 0;
    let step = PAGE_SIZE;
    let pages = 0;
    let fetched = 0;
    let duplicates = 0;
    let droppedNotOpen = 0;
    let keptHere = 0;
    let stopReason = "";
    let endSemantics = "";

    for (;;) {
      const params = new URLSearchParams({
        provider,
        category: "all",
        includeMarkets: "true",
        start: String(start),
        end: String(start + PAGE_SIZE),
      });
      const page = await getJson(`/events?${params}`);
      pages++;
      const data: any[] = page.data ?? [];

      if (pages === 1) {
        // end is exclusive if a full page returns exactly PAGE_SIZE items, inclusive if PAGE_SIZE + 1.
        if (data.length === PAGE_SIZE + 1) { step = PAGE_SIZE + 1; endSemantics = "inclusive"; }
        else if (data.length === PAGE_SIZE) endSemantics = "exclusive";
        else endSemantics = `undetermined (first page returned ${data.length})`;
        console.log(`${provider}: first page start=${start} end=${start + PAGE_SIZE} returned ${data.length} -> end is ${endSemantics}; stepping by ${step}`);
      }

      for (const ev of data) {
        fetched++;
        if (seen.has(ev.eventId)) { duplicates++; continue; }
        seen.add(ev.eventId);
        for (const k of Object.keys(ev)) eventFields.add(k);
        for (const k of Object.keys(ev.metadata ?? {})) metadataFields.add(k);
        for (const m of ev.markets ?? []) {
          for (const k of Object.keys(m)) marketFields.add(k);
          for (const k of Object.keys(m.pricing ?? {})) pricingFields.add(k);
          for (const f of DROPPED_MARKET_FIELDS) delete m[f];
        }
        if (!isOpenEvent(ev)) { droppedNotOpen++; continue; }
        ev.provider = provider;
        kept.push(ev);
        keptHere++;
      }
      process.stdout.write(`\r  ${provider}: page ${pages}, fetched ${fetched}, kept ${keptHere}`);

      if (data.length === 0) { stopReason = "page returned zero events"; break; }
      if (page.pagination?.hasNext === false) { stopReason = "pagination.hasNext=false"; break; }
      if (pages >= MAX_PAGES) { stopReason = `HIT ${MAX_PAGES}-PAGE CAP (more pages remained)`; break; }
      start += step;
      await sleep(DELAY_MS);
    }
    process.stdout.write("\n");
    perProvider[provider] = { pages, fetched, duplicates, droppedNotOpen, kept: keptHere, stopReason, endSemantics };
    console.log(`  ${provider}: ${JSON.stringify(perProvider[provider])}`);
  }

  const meta = {
    source: "jupiter",
    baseUrl: BASE_URL,
    query: "GET /events?provider=<p>&category=all&includeMarkets=true&start=<s>&end=<s+100>",
    providers: PROVIDERS,
    fetchedAt: new Date().toISOString(),
    durationSeconds: Math.round((Date.now() - started) / 1000),
    tradingStatus,
    perProvider,
    capHit: Object.values(perProvider).some((p: any) => p.stopReason.startsWith("HIT")),
    eventCount: kept.length,
    marketCount: kept.reduce((n, e) => n + (e.markets?.length ?? 0), 0),
    openMarketCount: kept.reduce((n, e) => n + (e.markets ?? []).filter((m: any) => m.status === "open").length, 0),
    droppedMarketFields: DROPPED_MARKET_FIELDS,
    eventFields: [...eventFields].sort(),
    metadataFields: [...metadataFields].sort(),
    marketFields: [...marketFields].sort(),
    pricingFields: [...pricingFields].sort(),
    requestStats: stats,
  };

  await mkdir("data", { recursive: true });
  const tmp = `${OUT}.tmp`;
  const ws = createWriteStream(tmp);
  const write = (s: string) => (ws.write(s) ? Promise.resolve() : new Promise<void>((r) => ws.once("drain", () => r())));
  await write(`{"meta":${JSON.stringify(meta)},"events":[\n`);
  for (let i = 0; i < kept.length; i++) await write(JSON.stringify(kept[i]) + (i < kept.length - 1 ? ",\n" : "\n"));
  await write("]}\n");
  await new Promise<void>((r, j) => ws.end((err?: Error | null) => (err ? j(err) : r())));
  await rename(tmp, OUT);

  console.log(
    `Saved ${OUT}: ${meta.eventCount} open events, ${meta.marketCount} markets (${meta.openMarketCount} open), ` +
      `${meta.durationSeconds}s, ${stats.requests} requests, ${stats.http429} x 429, ${stats.http5xx} x 5xx` +
      (meta.capHit ? " (300-PAGE CAP HIT)" : ""),
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.stack ?? err.message : err);
  process.exit(1);
});
