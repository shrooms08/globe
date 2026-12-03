// POST /api/orders/submit: sends a signed order to Jupiter, if it is one this server just built (see src/server/orders.ts).
import { locationRefusal } from "@/server/location";
import { NO_STORE, readBody } from "@/server/order-request";
import { submitOrder } from "@/server/orders";
import { isAddress } from "@/server/solana";

export async function POST(request: Request) {
  const { id, wallet, signedTransaction } = await readBody(request);
  // 1232 bytes is the largest Solana transaction: 1644 characters in base64.
  const valid = isAddress(id) && isAddress(wallet) && typeof signedTransaction === "string" && signedTransaction.length <= 1644;
  if (!valid) return Response.json({ error: "Invalid order" }, { status: 400 });
  return Response.json(locationRefusal(request) ?? (await submitOrder({ id, wallet, signedTransaction })), { headers: NO_STORE });
}
