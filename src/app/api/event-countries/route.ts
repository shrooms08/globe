// GET /api/event-countries?ids=a,b: the countries the current data or the saved record give each event. Read-only:
// nothing is fetched from Jupiter and nothing is saved. A local server in upstream mode asks this, for positions on
// events it doesn't hold. At most 50 ids, each up to 80 letters, digits, dots, dashes or underscores; anything else is a 400.
import { NO_STORE } from "@/server/order-request";
import { knownCountries } from "@/server/event-countries";

export const dynamic = "force-dynamic";
const MOST = 50;
const ID = /^[A-Za-z0-9_.-]{1,80}$/;

export async function GET(request: Request) {
  const asked = new URL(request.url).searchParams.get("ids");
  const ids = asked ? asked.split(",") : [];
  if (!ids.length || ids.length > MOST || !ids.every((id) => ID.test(id)))
    return Response.json({ error: `Give 1 to ${MOST} event ids, separated by commas` }, { status: 400, headers: NO_STORE });
  return Response.json({ countries: Object.fromEntries(await knownCountries([...new Set(ids)])) }, { headers: NO_STORE });
}
