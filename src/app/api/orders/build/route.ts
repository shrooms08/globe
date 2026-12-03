// POST /api/orders/build: the unsigned transaction for an order the player just confirmed (see src/server/orders.ts).
import { locationRefusal } from "@/server/location";
import { NO_STORE, readBody, readOrder } from "@/server/order-request";
import { buildRealOrder } from "@/server/orders";

export async function POST(request: Request) {
  const order = readOrder(await readBody(request));
  if (!order) return Response.json({ error: "Invalid order" }, { status: 400 });
  return Response.json(locationRefusal(request) ?? (await buildRealOrder(order)), { headers: NO_STORE });
}
