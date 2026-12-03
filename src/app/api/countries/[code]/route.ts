// GET /api/countries/[code]: that country's full event list.
import { getCountry } from "@/server/store";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const country = await getCountry(code);
  if (!country) return Response.json({ error: "Unknown country" }, { status: 404 });
  return Response.json(country, { headers: { "Cache-Control": "no-cache" } });
}
