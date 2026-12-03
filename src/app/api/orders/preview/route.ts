// POST /api/orders/preview: what an order would cost, in readable numbers only (see src/server/order-preview.ts).
// Anything the player can act on comes back as 200 with a plain message.
import { locationRefusal } from "@/server/location";
import { previewOrder } from "@/server/order-preview";
import { NO_STORE, readBody, readOrder } from "@/server/order-request";

export async function POST(request: Request) {
  const body = await readBody(request);
  const order = readOrder(body);
  const { priceUsd } = body;
  if (!order || typeof priceUsd !== "number" || !(priceUsd > 0 && priceUsd <= 1)) return Response.json({ error: "Invalid order" }, { status: 400 });
  return Response.json(locationRefusal(request) ?? (await previewOrder({ ...order, priceUsd })), { headers: NO_STORE });
}
