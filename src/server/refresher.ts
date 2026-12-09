// Keeps the store fresh: refreshes at boot when the data is older than REFRESH_MINUTES (default 10), then again
// REFRESH_MINUTES after each success, or 2 minutes after a failure. Never two at once. Started by src/instrumentation.ts.

import { buildSnapshot, toGlobeEvent, type GEvent } from "./globe-builder.ts";
import { isOpenEvent, jupiterQueue, pullEvents, type JupiterError } from "./jupiter.ts";
import { updateMovers } from "./movers.ts";
import { rememberEvents } from "./event-countries.ts";
import { getData, isRefreshing, replaceData, setLastRefresh, setRefreshing } from "./store.ts";
import { openStorage } from "./storage.ts";
import { UPSTREAM } from "./upstream.ts";

const PROVIDER = "polymarket";
// A pull that returns far fewer events than we have is more likely a bad response than a real change. It is
// refused once; if the next pull agrees, it is accepted.
const MIN_SHARE = 0.5;
const RETRY_MS = 2 * 60_000;
// More HTTP 429 than this in one refresh: leave more room between requests for the rest of it.
const MANY_429 = 5;
const SLOW_SPACING_MS = 1500;

const shared = globalThis as typeof globalThis & { __globeRefresher?: { started: boolean; smallPulls: number } };
const state = (shared.__globeRefresher ??= { started: false, smallPulls: 0 });

const intervalMs = () => {
  const n = Number(process.env.REFRESH_MINUTES);
  return Math.min((n > 0 ? n : 10) * 60_000, 2 ** 31 - 1); // longest delay a timer accepts
};
/** For /api/health: never a path, a response body or a stack trace. */
function plainReason(err: unknown): string {
  const { status, message } = err as Partial<JupiterError>;
  if (status === 429) return "Jupiter kept limiting requests for 3 minutes.";
  if (status === null) return "Jupiter couldn't be reached.";
  if (status) return `Jupiter answered with an error (HTTP ${status}).`;
  return String(message).slice(0, 160);
}
const breathe = () => new Promise<void>((r) => setImmediate(r));

/** True when new data is in place. */
export async function refreshOnce(): Promise<boolean> {
  if (isRefreshing()) {
    console.warn("[refresh] skipped: one is already running");
    return false;
  }
  setRefreshing(true);
  const t0 = Date.now();
  const before = { ...jupiterQueue.stats };
  const limited = () => jupiterQueue.stats.http429 - before.http429;
  let pagesRead = 0;
  console.log("[refresh] started");
  try {
    // Each page is reduced to the selected events as it arrives; the raw page is then dropped.
    const selected: GEvent[] = [];
    const pages = pullEvents(PROVIDER);
    let step = await pages.next();
    while (!step.done) {
      pagesRead++;
      if (limited() > MANY_429) jupiterQueue.setSpacing(SLOW_SPACING_MS);
      const { events, fetchedAt } = step.value;
      for (let i = 0; i < events.length; i++) {
        const ge = isOpenEvent(events[i]) ? toGlobeEvent(events[i], fetchedAt) : null;
        if (ge) selected.push(ge);
        if (i % 10 === 9) await breathe(); // let page requests through while tagging
      }
      step = await pages.next();
    }
    const summary = step.value;

    const current = (await getData()).globe.totals.activeEvents;
    if (selected.length === 0) throw new Error("pull returned no usable events");
    if (selected.length < current * MIN_SHARE && ++state.smallPulls < 2)
      throw new Error(`pull returned ${selected.length} events, under half of the current ${current}; keeping the old data for now`);
    state.smallPulls = 0;

    const pulledAt = new Date();
    const movers = await updateMovers(selected, pulledAt.getTime());
    const { globe, countries } = buildSnapshot(selected, pulledAt.toISOString());
    globe.movers = movers;
    await replaceData({ globe, countries });
    await rememberEvents(selected.map((e) => ({ eventId: e.eventId, title: e.title, countries: e.countries })), pulledAt);
    const s = jupiterQueue.stats;
    console.log(
      `[refresh] done: ${summary.pages} pages, ${((Date.now() - t0) / 1000).toFixed(1)}s, ${selected.length} events, ` +
        `${globe.totals.countries} countries, ${limited()} x 429, ${s.transient - before.transient} x 5xx/timeout` +
        (summary.capHit ? `, ${summary.stopReason}` : ""),
    );
    setLastRefresh({ ok: true, finishedAt: new Date().toISOString(), pages: pagesRead, events: selected.length, countries: globe.totals.countries, rateLimited: limited(), error: null });
    return true;
  } catch (err) {
    setLastRefresh({ ok: false, finishedAt: new Date().toISOString(), pages: pagesRead, events: null, countries: null, rateLimited: limited(), error: plainReason(err) });
    console.error(`[refresh] failed after ${((Date.now() - t0) / 1000).toFixed(1)}s; keeping the old data:`, err);
    return false;
  } finally {
    jupiterQueue.setSpacing();
    setRefreshing(false);
  }
}

export async function startRefresher(): Promise<void> {
  if (state.started) return; // dev server reloads call this again
  state.started = true;
  if (UPSTREAM) {
    if (process.env.NODE_ENV === "production") {
      console.error("[globe] GLOBE_UPSTREAM is only for local development, so this production server won't start. Unset it, or run: GLOBE_UPSTREAM= npm start");
      process.exit(1);
    }
    console.log(`[globe] upstream mode: map data and prices come from ${UPSTREAM}; Jupiter is only called for wallets and orders`);
    return;
  }
  console.log(`[globe] live mode: refreshing from Jupiter every ${intervalMs() / 60_000} minutes`);
  // On a stop signal Next.js waits for open connections, and an open tab polling prices never lets go: the old server
  // would live on and share the Jupiter rate limit with the new one. Hosts usually kill after 10 seconds.
  for (const signal of ["SIGTERM", "SIGINT"] as const) process.once(signal, () => setTimeout(() => process.exit(0), 8_000));
  await openStorage();
  const { globe } = await getData();
  const loop = async () => {
    setTimeout(loop, (await refreshOnce()) ? intervalMs() : RETRY_MS);
  };
  const age = Date.now() - Date.parse(globe.pulledAt);
  setTimeout(loop, Math.max(0, intervalMs() - (Number.isFinite(age) ? age : Infinity)));
}
