// Keeps the store fresh: refreshes at boot when the data is older than REFRESH_MINUTES (default 10), then again
// REFRESH_MINUTES after each refresh finishes. Never two at once. Started by src/instrumentation.ts.

import { buildSnapshot, toGlobeEvent, type GEvent } from "./globe-builder.ts";
import { isOpenEvent, jupiterQueue, pullEvents } from "./jupiter.ts";
import { getData, isRefreshing, replaceData, setRefreshing } from "./store.ts";

const PROVIDER = "polymarket";
// A pull that returns far fewer events than we have is more likely a bad response than a real change. It is
// refused once; if the next pull agrees, it is accepted.
const MIN_SHARE = 0.5;

const shared = globalThis as typeof globalThis & { __globeRefresher?: { started: boolean; smallPulls: number } };
const state = (shared.__globeRefresher ??= { started: false, smallPulls: 0 });

const intervalMs = () => {
  const n = Number(process.env.REFRESH_MINUTES);
  return Math.min((n > 0 ? n : 10) * 60_000, 2 ** 31 - 1); // longest delay a timer accepts
};
const breathe = () => new Promise<void>((r) => setImmediate(r));

export async function refreshOnce(): Promise<void> {
  if (isRefreshing()) {
    console.warn("[refresh] skipped: one is already running");
    return;
  }
  setRefreshing(true);
  const t0 = Date.now();
  const before = { ...jupiterQueue.stats };
  console.log("[refresh] started");
  try {
    // Each page is reduced to the selected events as it arrives; the raw page is then dropped.
    const selected: GEvent[] = [];
    const pages = pullEvents(PROVIDER);
    let step = await pages.next();
    while (!step.done) {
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

    const { globe, countries } = buildSnapshot(selected, new Date().toISOString());
    await replaceData({ globe, countries });
    const s = jupiterQueue.stats;
    console.log(
      `[refresh] done: ${summary.pages} pages, ${((Date.now() - t0) / 1000).toFixed(1)}s, ${selected.length} events, ` +
        `${globe.totals.countries} countries, ${s.http429 - before.http429} x 429, ${s.transient - before.transient} x 5xx/timeout` +
        (summary.capHit ? `, ${summary.stopReason}` : ""),
    );
  } catch (err) {
    console.error(`[refresh] failed after ${((Date.now() - t0) / 1000).toFixed(1)}s; keeping the old data:`, err);
  } finally {
    setRefreshing(false);
  }
}

export async function startRefresher(): Promise<void> {
  if (state.started) return; // dev server reloads call this again
  state.started = true;
  // On a stop signal Next.js waits for open connections, and an open tab polling prices never lets go: the old server
  // would live on and share the Jupiter rate limit with the new one. Hosts usually kill after 10 seconds.
  for (const signal of ["SIGTERM", "SIGINT"] as const) process.once(signal, () => setTimeout(() => process.exit(0), 8_000));
  const { globe } = await getData();
  const loop = async () => {
    await refreshOnce();
    setTimeout(loop, intervalMs());
  };
  const age = Date.now() - Date.parse(globe.pulledAt);
  setTimeout(loop, Math.max(0, intervalMs() - (Number.isFinite(age) ? age : Infinity)));
}
