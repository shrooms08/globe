// GET /api/live/[code]: current prices for that country's top 8 events, its top 8 in ?category=, or one ?event=.
// ?open= adds every outcome of the event whose row is expanded (see src/server/live.ts).
import { isMarkerCategory } from "@/lib/globe-data";
import { livePrices } from "@/server/live";

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const query = new URL(request.url).searchParams;
  const category = query.get("category");
  if (category !== null && !isMarkerCategory(category)) return Response.json({ error: "Unknown category" }, { status: 400 });
  const prices = /^[A-Z]{2}$/.test(code) ? await livePrices(code, category, query.get("event"), query.get("open")) : null;
  if (!prices) return Response.json({ error: "Unknown country" }, { status: 404 });
  return Response.json(prices, { headers: { "Cache-Control": "no-store" } });
}
