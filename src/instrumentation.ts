// Runs once when the server starts (next start / next dev), before it accepts requests.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;
  const { startRefresher } = await import("./server/refresher");
  await startRefresher();
}
