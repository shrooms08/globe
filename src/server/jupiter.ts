// Server-only Jupiter Prediction API client. EVERY Jupiter request goes through the one queue below.
//
//   GET /events?provider=<p>&category=all&includeMarkets=true&start=<s>&end=<e>   100 events per page max,
//       `end` exclusive, response { data, pagination: { start, end, hasNext } }
//   GET /events/<id>?includeMarkets=true   one event with every market's current price, in one request
//   POST /orders   builds an unsigned order (src/server/order-preview.ts, src/server/orders.ts)
//
// The API key is read from the environment here and only ever sent as the x-api-key header. Errors carry
// path, status and body, never headers.

const BASE_URL = "https://api.jup.ag/prediction/v1";
const MIN_SPACING_MS = 1100;
const MAX_429_RETRIES = 5; // live prices and positions
const REFRESH_PATIENCE_MS = 3 * 60_000; // a refresh page keeps trying through HTTP 429 for this long
const FIRST_PAUSE_MS = 2_000; // after an HTTP 429 the whole queue pauses; the pause doubles until a request succeeds
const MAX_PAUSE_MS = 30_000;
const MAX_TRANSIENT_RETRIES = 3; // 5xx, timeouts, dropped connections
// Live prices go ahead of refresh pages, except that a waiting refresh page gets one slot after this many live
// requests in a row. Without it, a few visitors watching different countries would block the refresh forever.
const MAX_LIVE_STREAK = 4;
const PAGE_SIZE = 100;

/** Orders first, then a wallet's positions (a player is waiting), then live prices, then refresh pages. */
type Priority = "order" | "wallet" | "live" | "refresh";
type Job = {
  path: string;
  body?: string; // JSON: sent as a POST
  priority: Priority;
  timeoutMs: number;
  n429: number;
  since?: number; // first attempt
  nTransient: number;
  resolve: (v: any) => void;
  reject: (e: Error) => void;
};

/** Read status and body by name, not with instanceof: Next.js bundles give each route its own copy of this class. */
export class JupiterError extends Error {
  constructor(message: string, readonly status: number | null, readonly body = "") {
    super(message);
  }
}

function createQueue() {
  const waiting: Record<Priority, Job[]> = { order: [], wallet: [], live: [], refresh: [] };
  const total = () => Object.values(waiting).reduce((n, jobs) => n + jobs.length, 0);
  const stats = { requests: 0, http429: 0, transient: 0 };
  let lastStart = 0;
  let pausedUntil = 0;
  let pauseMs = 0; // 0: the last request that could tell us succeeded
  let pausedAt = 0;
  let spacing = MIN_SPACING_MS;
  let liveStreak = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const next = (): Job | undefined => {
    if (waiting.order.length) return waiting.order.shift();
    const live = waiting.wallet.length ? waiting.wallet : waiting.live;
    const refreshTurn = waiting.refresh.length > 0 && (live.length === 0 || liveStreak >= MAX_LIVE_STREAK);
    liveStreak = refreshTurn ? 0 : liveStreak + 1;
    return (refreshTurn ? waiting.refresh : live).shift();
  };

  const pump = () => {
    if (timer || total() === 0) return;
    const at = Math.max(lastStart + spacing, pausedUntil);
    timer = setTimeout(() => {
      timer = null;
      if (Date.now() < pausedUntil) return pump(); // a 429 arrived while waiting
      const job = next();
      if (job) {
        lastStart = Date.now();
        void run(job);
      }
      pump();
    }, Math.max(0, at - Date.now()));
  };

  /** Put a job back at the front of its line; it waits for a normal slot like any other request. */
  const retry = (job: Job, delayMs = 0) => {
    setTimeout(() => {
      waiting[job.priority].unshift(job);
      pump();
    }, delayMs);
  };

  const run = async (job: Job) => {
    const key = process.env.JUPITER_API_KEY;
    if (!key) return job.reject(new Error("JUPITER_API_KEY is not set on the server"));
    stats.requests++;
    const started = Date.now();
    job.since ??= started;
    const order = job.priority === "order"; // someone is watching: fail fast and let them retry
    let failure: string;
    let status: number | null = null;
    let body = "";
    try {
      const res = await fetch(`${BASE_URL}${job.path}`, {
        method: job.body ? "POST" : "GET",
        body: job.body,
        headers: { "x-api-key": key, accept: "application/json", ...(job.body ? { "content-type": "application/json" } : {}) },
        signal: AbortSignal.timeout(job.timeoutMs),
        cache: "no-store",
      });
      if (res.ok) {
        if (started >= pausedAt) pauseMs = 0;
        return job.resolve(await res.json());
      }
      status = res.status;
      body = (await res.text()).slice(0, 500);
      failure = `${job.body ? "POST" : "GET"} ${job.path} failed: HTTP ${res.status}\n${body}`;
      if (res.status === 429) {
        stats.http429++;
        const now = Date.now();
        // A request that was already on its way when the pause began says nothing new: it doesn't make the pause grow.
        if (started >= pausedAt) {
          pauseMs = Math.min(pauseMs * 2 || FIRST_PAUSE_MS, MAX_PAUSE_MS);
          pausedAt = now;
        }
        const reset = Number(res.headers.get("x-ratelimit-reset"));
        pausedUntil = Math.max(pausedUntil, now + pauseMs, reset ? reset * 1000 + 250 : 0);
        console.warn(`[jupiter] HTTP 429 on ${job.path}; queue paused ${pausedUntil - now} ms`);
        const again = job.priority === "refresh" ? now - job.since < REFRESH_PATIENCE_MS : job.n429++ < (order ? 1 : MAX_429_RETRIES);
        if (again) return retry(job);
        return job.reject(new JupiterError(failure, status, body));
      }
      if (res.status < 500) return job.reject(new JupiterError(failure, status, body));
    } catch (err) {
      failure = `GET ${job.path} failed: ${err instanceof Error ? `${err.name}: ${err.message}` : String(err)}`;
    }
    stats.transient++;
    if (job.nTransient++ < (order ? 0 : MAX_TRANSIENT_RETRIES)) return retry(job, 2000 * 2 ** (job.nTransient - 1));
    job.reject(new JupiterError(failure, status, body));
  };

  return {
    stats,
    /** The gap between requests; without a value, back to normal. */
    setSpacing: (ms = MIN_SPACING_MS) => { spacing = ms; },
    waiting: (priority: Priority) => waiting[priority].length,
    /** GET, or POST when a body is given. */
    get: (path: string, priority: Priority, timeoutMs: number, body?: unknown) =>
      new Promise<any>((resolve, reject) => {
        waiting[priority].push({ path, body: body === undefined ? undefined : JSON.stringify(body), priority, timeoutMs, n429: 0, nTransient: 0, resolve, reject });
        pump();
      }),
  };
}

// One queue per process: Next.js bundles startup code and routes separately, so module state is not shared.
const shared = globalThis as typeof globalThis & { __jupiterQueue?: ReturnType<typeof createQueue> };
export const jupiterQueue = (shared.__jupiterQueue ??= createQueue());

export const isOpenEvent = (ev: any) => (ev.markets ?? []).some((m: any) => m.status === "open");

/** One event with all of its markets and their current prices (one request). */
export const fetchEvent = (eventId: string) =>
  jupiterQueue.get(`/events/${encodeURIComponent(eventId)}?includeMarkets=true`, "live", 20_000);

export const fetchTradingStatus = (priority: Priority = "refresh") =>
  jupiterQueue.get("/trading-status", priority, 12_000) as Promise<{ trading_active: boolean }>;

/** One market's live state (title, status, prices). */
export const fetchMarket = (marketId: string) => jupiterQueue.get(`/markets/${encodeURIComponent(marketId)}`, "order", 12_000);

/** Send a signed order. Repeating it is safe: Solana runs a given signed transaction at most once. */
export const executeOrder = (signedTransaction: string, context: unknown) =>
  jupiterQueue.get("/execute", "order", 40_000, { signedTransaction, context });

export const fetchOrderStatus = (id: string) => jupiterQueue.get(`/orders/status/${id}`, "order", 12_000);
export const fetchHistory = (owner: string) => jupiterQueue.get(`/history?ownerPubkey=${owner}&start=0&end=20`, "order", 12_000);
export const fetchPositions = (owner: string) => jupiterQueue.get(`/positions?ownerPubkey=${owner}&start=0&end=100`, "wallet", 15_000);

/** Build an unsigned order. The response includes a transaction: callers must not log or store it. */
export const buildOrder = (order: Record<string, unknown>) => jupiterQueue.get("/orders", "order", 14_000, order);

export type EventPage = { events: any[]; fetchedAt: string };
export type PullSummary = { pages: number; fetched: number; duplicates: number; stopReason: string; capHit: boolean };

/** Every event of one provider, page by page, without repeats. Only the current page is held in memory. */
export async function* pullEvents(provider: string, maxPages = 300): AsyncGenerator<EventPage, PullSummary> {
  const seen = new Set<string>();
  const sum: PullSummary = { pages: 0, fetched: 0, duplicates: 0, stopReason: "", capHit: false };
  for (let start = 0; ; start += PAGE_SIZE) {
    const params = new URLSearchParams({
      provider, category: "all", includeMarkets: "true", start: String(start), end: String(start + PAGE_SIZE),
    });
    const page = await jupiterQueue.get(`/events?${params}`, "refresh", 90_000);
    if (!Array.isArray(page?.data)) throw new Error(`GET /events?${params}: response has no data array`);
    sum.pages++;
    sum.fetched += page.data.length;
    const events = page.data.filter((ev: any) => !seen.has(ev.eventId) && seen.add(ev.eventId));
    sum.duplicates += page.data.length - events.length;
    yield { events, fetchedAt: new Date().toISOString() };
    if (page.data.length === 0) sum.stopReason = "page returned zero events";
    else if (page.pagination?.hasNext === false) sum.stopReason = "pagination.hasNext=false";
    else if (sum.pages >= maxPages) {
      sum.stopReason = `HIT ${maxPages}-PAGE CAP (more pages remained)`;
      sum.capHit = true;
    }
    if (sum.stopReason) return sum;
  }
}
