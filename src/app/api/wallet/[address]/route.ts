// GET /api/wallet/[address]: SOL and the balance of each token Jupiter accepts as a prediction deposit.
import { isAddress, walletBalances } from "@/server/solana";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  if (!isAddress(address)) return Response.json({ error: "Not a Solana address" }, { status: 400 });
  try {
    return Response.json(await walletBalances(address), { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[wallet]", (err as Error).message);
    return Response.json({ error: "Balance unavailable" }, { status: 503 });
  }
}
