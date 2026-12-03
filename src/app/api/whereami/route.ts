// GET /api/whereami: the visitor's country and whether they can trade. Never their IP address.
import { NO_STORE } from "@/server/order-request";
import { whereIs } from "@/server/location";

export async function GET(request: Request) {
  return Response.json(whereIs(request), { headers: NO_STORE });
}
