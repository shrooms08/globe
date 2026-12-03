// Server-only Jupiter Prediction API client. EVERY Jupiter request goes through the one queue below.
//
//   GET /events?provider=<p>&category=all&includeMarkets=true&start=<s>&end=<e>   100 events per page max,
//       `end` exclusive, response { data, pagination: { start, end, hasNext } }
//   GET /events/<id>?includeMarkets=true   one event with every market's current price, in one request
//
// The API key is read from the environment here and only ever sent as the x-api-key header. Errors carry
// path, status and body, never headers.

const BASE_URL = "https://api.jup.ag/prediction/v1";
const MIN_SPACING_MS = 1100;
const MAX_429_RETRIES = 5;
const MAX_TRANSIENT_RETRIES = 3; // 5xx, timeouts, dropped connections
// Live prices go ahead of refresh pages, except that a waiting refresh page gets one slot after this many live
// requests in a row. Without it, a few visitors watching different countries would block the refresh forever.
const MAX_LIVE_STREAK = 4;
const PAGE_SIZE = 100;

type Priority = "live" | "refresh";
type Job = {
  path: string;
  priority: Priority;
  timeoutMs: number;
  n429: number;
  nTransient: number;
  resolve: (v: any) => void;
  reject: (e: Error) => void;
};

function createQueue() {
  const waiting: Record<Priority, Job[]> = { live: [], refresh: [] };
  const stats = { requests: 0, http429: 0, transient: 0 };
  let lastStart = 0;
  let pausedUntil = 0;
  let liveStreak = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const next = (): Job | undefined => {
    const refreshTurn = waiting.refresh.length > 0 && (waiting.live.length === 0 || liveStreak >= MAX_LIVE_STREAK);
    liveStreak = refreshTurn ? 0 : liveStreak + 1;
    return (refreshTurn ? waiting.refresh : waiting.live).shift();
  };

  const pump = () => {
    if (timer || waiting.live.length + waiting.refresh.length === 0) return;
    const at = Math.max(lastStart + MIN_SPACING_MS, pausedUntil);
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
    let failure: string;
    try {
      const res = await fetch(`${BASE_URL}${job.path}`, {
        headers: { "x-api-key": key, accept: "application/json" },
        signal: AbortSignal.timeout(job.timeoutMs),
        cache: "no-store",
      });
      if (res.ok) return job.resolve(await res.json());
      const body = (await res.text()).slice(0, 500);
      failure = `GET ${job.path} failed: HTTP ${res.status}\n${body}`;
      if (res.status === 429) {
        stats.http429++;
        const reset = Number(res.headers.get("x-ratelimit-reset"));
        pausedUntil = Math.max(pausedUntil, reset ? reset * 1000 + 250 : Date.now() + 2000);
        console.warn(`[jupiter] HTTP 429 on ${job.path}; queue paused ${Math.max(0, pausedUntil - Date.now())} ms`);
        if (job.n429++ < MAX_429_RETRIES) return retry(job);
        return job.reject(new Error(failure));
      }
      if (res.status < 500) return job.reject(new Error(failure));
    } catch (err) {
      failure = `GET ${job.path} failed: ${err instanceof Error ? `${err.name}: ${err.message}` : String(err)}`;
    }
    stats.transient++;
    if (job.nTransient++ < MAX_TRANSIENT_RETRIES) return retry(job, 2000 * 2 ** (job.nTransient - 1));
    job.reject(new Error(failure));
  };

  return {
    stats,
    waitingLive: () => waiting.live.length,
    get: (path: string, priority: Priority, timeoutMs: number) =>
      new Promise<any>((resolve, reject) => {
        waiting[priority].push({ path, priority, timeoutMs, n429: 0, nTransient: 0, resolve, reject });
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

export const fetchTradingStatus = () => jupiterQueue.get("/trading-status", "refresh", 20_000);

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
