// GET /api/positions/[address]: the wallet's prediction positions (open, and won but not yet paid out), where each is on
// the map, and totals.
import { NO_STORE } from "@/server/order-request";
import { positions } from "@/server/positions";
import { isAddress } from "@/server/solana";

export async function GET(_request: Request, { params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  if (!isAddress(address)) return Response.json({ error: "Not a Solana address" }, { status: 400 });
  try {
    return Response.json(await positions(address), { headers: NO_STORE });
  } catch (err) {
    console.error("[positions]", (err as Error).message);
    return Response.json({ error: "Positions unavailable" }, { status: 503 });
  }
}
