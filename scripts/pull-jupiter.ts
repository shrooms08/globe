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

//
// Requests, pacing, retries and paging are shared with the live server (src/server/jupiter.ts).
// Options: --out=<file> (default data/jupiter-events.json), --max-pages=<n> per provider (default 300).

import { createWriteStream } from "node:fs";
import { mkdir, rename } from "node:fs/promises";
import { dirname } from "node:path";
import { fetchTradingStatus, isOpenEvent, jupiterQueue, pullEvents } from "../src/server/jupiter.ts";

const PROVIDERS = ["polymarket", "kalshi"] as const;
const DROPPED_MARKET_FIELDS = ["rulesPrimary", "rulesSecondary"];
const option = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const OUT = option("out") ?? "data/jupiter-events.json";
const MAX_PAGES = Number(option("max-pages") ?? 300);

process.loadEnvFile(".env");
const { stats } = jupiterQueue;

async function main() {
  const started = Date.now();
  const eventFields = new Set<string>();
  const metadataFields = new Set<string>();
  const marketFields = new Set<string>();
  const pricingFields = new Set<string>();

  const tradingStatus = await fetchTradingStatus();
  console.log(`trading-status: ${JSON.stringify(tradingStatus)}`);

  const kept: any[] = [];
  const perProvider: Record<string, any> = {};

  for (const provider of PROVIDERS) {
    let droppedNotOpen = 0;
    let keptHere = 0;
    const pull = pullEvents(provider, MAX_PAGES);
    let step = await pull.next();
    for (let page = 1; !step.done; page++, step = await pull.next()) {
      for (const ev of step.value.events) {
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
      process.stdout.write(`\r  ${provider}: page ${page}, kept ${keptHere}`);
    }
    process.stdout.write("\n");
    const { pages, fetched, duplicates, stopReason } = step.value;
    perProvider[provider] = { pages, fetched, duplicates, droppedNotOpen, kept: keptHere, stopReason };
    console.log(`  ${provider}: ${JSON.stringify(perProvider[provider])}`);
  }

  const meta = {
    source: "jupiter",
    baseUrl: "https://api.jup.ag/prediction/v1",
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

  await mkdir(dirname(OUT), { recursive: true });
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
      `${meta.durationSeconds}s, ${stats.requests} requests, ${stats.http429} x 429, ${stats.transient} x 5xx/timeout` +
      (meta.capHit ? " (PAGE CAP HIT)" : ""),
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.stack ?? err.message : err);
  process.exit(1);
});
