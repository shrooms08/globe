// Pulls ALL open events (with nested markets) and saves them to data/events.json.
//
// Source: Kalshi public Trade API (no API key). DFlow production
// (https://prediction-markets-api.dflow.net/api/v1/events) returned HTTP 403 with an
// empty body when probed unauthenticated, and the DFlow dev host does not resolve
// (NXDOMAIN), so we fall back to Kalshi, which is the venue DFlow tokenises.
//
// Verified against docs.kalshi.com and a real response:
//   GET /events?status=open&with_nested_markets=true&limit=200&cursor=<cursor>
//   response: { events: EventData[], cursor: string, milestones: [] }; cursor "" = last page.
//   limit max is 200 for /events. /events excludes multivariate (combo) events.
//   Events carry no tags; tags live on the series (GET /series, not paginated).

import { mkdir, writeFile } from "node:fs/promises";

const BASE_URL = "https://external-api.kalshi.com/trade-api/v2";
const SOURCE = "kalshi-public";
const PAGE_LIMIT = 200;
const DELAY_MS = 300;
const MAX_EVENTS = 30_000;
const MAX_DURATION_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 6;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function getJson(url: string): Promise<any> {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { headers: { accept: "application/json" } });
    if (res.ok) return res.json();
    const body = await res.text();
    const retryable = res.status === 429 || res.status >= 500;
    if (!retryable || attempt >= MAX_ATTEMPTS) {
      throw new Error(`GET ${url} failed after ${attempt} attempt(s): HTTP ${res.status}\n${body}`);
    }
    const backoff = Math.min(30_000, 1000 * 2 ** (attempt - 1));
    console.warn(`HTTP ${res.status} on ${url}; retry ${attempt}/${MAX_ATTEMPTS - 1} in ${backoff} ms`);
    await sleep(backoff);
  }
}

async function main() {
  const started = Date.now();

  // 1. Series (for tags and series-level category; event.category is deprecated).
  console.log("Fetching series list...");
  const seriesResp = await getJson(`${BASE_URL}/series`);
  const seriesAll: any[] = seriesResp.series ?? [];
  console.log(`  ${seriesAll.length} series`);
  await sleep(DELAY_MS);

  // 2. Open events with nested markets, cursor-paginated.
  const events: any[] = [];
  const seen = new Set<string>();
  let cursor = "";
  let pages = 0;
  let stopReason: string | null = null;

  while (true) {
    const params = new URLSearchParams({
      status: "open",
      with_nested_markets: "true",
      limit: String(PAGE_LIMIT),
    });
    if (cursor) params.set("cursor", cursor);
    const page = await getJson(`${BASE_URL}/events?${params}`);
    pages++;
    for (const ev of page.events ?? []) {
      if (seen.has(ev.event_ticker)) continue; // pages are not snapshots; dedupe
      seen.add(ev.event_ticker);
      events.push(ev);
    }
    cursor = page.cursor ?? "";
    process.stdout.write(`\r  page ${pages}: ${events.length} events`);
    if (!cursor) break;
    if (events.length >= MAX_EVENTS) { stopReason = `hit ${MAX_EVENTS}-event cap`; break; }
    if (Date.now() - started >= MAX_DURATION_MS) { stopReason = "hit 15-minute time cap"; break; }
    await sleep(DELAY_MS);
  }
  process.stdout.write("\n");

  // Keep only the series referenced by the pulled events, with the fields we use.
  const used = new Set(events.map((e) => e.series_ticker));
  const series: Record<string, { title: string; category: string; categories: string[]; tags: string[] }> = {};
  for (const s of seriesAll) {
    if (!used.has(s.ticker)) continue;
    series[s.ticker] = {
      title: s.title,
      category: s.category,
      categories: s.categories ?? [],
      tags: s.tags ?? [],
    };
  }

  const out = {
    source: SOURCE,
    baseUrl: BASE_URL,
    query: "GET /events?status=open&with_nested_markets=true&limit=200 (cursor-paginated) + GET /series",
    fetchedAt: new Date().toISOString(),
    durationSeconds: Math.round((Date.now() - started) / 1000),
    pages,
    complete: stopReason === null,
    stopReason,
    eventCount: events.length,
    marketCount: events.reduce((n, e) => n + (e.markets?.length ?? 0), 0),
    series,
    events,
  };
  await mkdir("data", { recursive: true });
  await writeFile("data/events.json", JSON.stringify(out));
  console.log(
    `Saved data/events.json: ${out.eventCount} events, ${out.marketCount} markets, ${pages} pages, ` +
      `${out.durationSeconds}s${stopReason ? ` (STOPPED EARLY: ${stopReason})` : ""}`,
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.stack ?? err.message : err);
  process.exit(1);
});
