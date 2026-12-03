// GET /api/countries/[code]: that country's full event list.
import { getData } from "@/server/store";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const { countries } = await getData();
  if (!Object.hasOwn(countries, code)) return Response.json({ error: "Unknown country" }, { status: 404 });
  return Response.json(countries[code], { headers: { "Cache-Control": "no-cache" } });
}
