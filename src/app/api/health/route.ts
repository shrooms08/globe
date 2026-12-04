// GET /api/health: for the host's health checks. Reads memory and DATA_DIR, never Jupiter.
import { NO_STORE } from "@/server/order-request";
import { getData, isRefreshing, lastRefresh } from "@/server/store";
import { storageStatus } from "@/server/storage";

export const dynamic = "force-dynamic";

export async function GET() {
  const { globe } = await getData();
  const listed = Object.values(globe.movers?.byCategory ?? {}).flat().map((m) => m.marketId);
  const movers = { windowMinutes: globe.movers?.windowMinutes ?? 0, count: new Set(listed).size };
  return Response.json({ ok: true, pulledAt: globe.pulledAt, refreshing: isRefreshing(), lastRefresh: lastRefresh(), movers, storage: await storageStatus() }, { headers: NO_STORE });
}
