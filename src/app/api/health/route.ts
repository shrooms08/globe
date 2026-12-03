// GET /api/health: for the host's health checks. Reads memory only, never Jupiter.
import { NO_STORE } from "@/server/order-request";
import { getData, isRefreshing, lastRefresh } from "@/server/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const { globe } = await getData();
  return Response.json({ ok: true, pulledAt: globe.pulledAt, refreshing: isRefreshing(), lastRefresh: lastRefresh() }, { headers: NO_STORE });
}
