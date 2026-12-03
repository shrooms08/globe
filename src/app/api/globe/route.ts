// GET /api/globe: the globe data, plus pulledAt and refreshing. Unchanged data answers 304.
import { getData, isRefreshing } from "@/server/store";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { globe } = await getData();
  const refreshing = isRefreshing();
  const headers = { "Cache-Control": "no-cache", ETag: `W/"${globe.pulledAt}-${refreshing ? 1 : 0}"` };
  if (request.headers.get("if-none-match") === headers.ETag) return new Response(null, { status: 304, headers });
  return Response.json({ ...globe, refreshing }, { headers });
}
