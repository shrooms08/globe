// GET /api/event-countries?ids=a,b: the countries the current data or the saved record give each event. Read-only:
// nothing is fetched or saved. A local server in upstream mode asks this, for positions on events it doesn't hold.
import { NO_STORE } from "@/server/order-request";
import { knownCountries } from "@/server/event-countries";

export const dynamic = "force-dynamic";
const MOST = 100;

export async function GET(request: Request) {
  const ids = (new URL(request.url).searchParams.get("ids") ?? "").split(",").filter((id) => /^[\w.-]{1,100}$/.test(id)).slice(0, MOST);
  return Response.json({ countries: Object.fromEntries(await knownCountries(ids)) }, { headers: NO_STORE });
}
