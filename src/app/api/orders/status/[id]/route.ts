// GET /api/orders/status/[id]?wallet=: pending, partly filled, filled, failed or expired.
import { NO_STORE } from "@/server/order-request";
import { orderStatus } from "@/server/orders";
import { isAddress } from "@/server/solana";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const wallet = new URL(request.url).searchParams.get("wallet");
  if (!isAddress(id) || !isAddress(wallet)) return Response.json({ error: "Unknown order" }, { status: 400 });
  return Response.json(await orderStatus(id, wallet), { headers: NO_STORE });
}
