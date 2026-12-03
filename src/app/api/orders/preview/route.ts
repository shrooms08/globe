// POST /api/orders/preview: what an order would cost, in readable numbers only (see src/server/order-preview.ts).
// Anything the player can act on comes back as 200 with a plain message.
import { MAX_ORDER_USD, MIN_ORDER_USD, type PreviewRequest, type PreviewResponse } from "@/lib/trade";
import { LOCATION, previewOrder } from "@/server/order-preview";
import { isAddress } from "@/server/solana";

// Jupiter blocks these countries by IP address, but it only sees this server's address. So the player's country,
// from the header the host or CDN adds, is checked here.
const BLOCKED = new Set(["US", "KR"]);
const COUNTRY_HEADERS = ["cf-ipcountry", "x-vercel-ip-country", "cloudfront-viewer-country", "x-country-code"];

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Partial<PreviewRequest> | null;
  const { wallet, marketId, side, amountUsd, priceUsd } = body ?? {};
  const valid =
    isAddress(wallet) &&
    typeof marketId === "string" && marketId.length < 100 &&
    (side === "yes" || side === "no") &&
    typeof amountUsd === "number" && amountUsd >= MIN_ORDER_USD && amountUsd <= MAX_ORDER_USD &&
    typeof priceUsd === "number" && priceUsd > 0 && priceUsd <= 1;
  if (!valid) return Response.json({ error: "Invalid order" }, { status: 400 });

  const headers = { "Cache-Control": "no-store" };
  if (COUNTRY_HEADERS.some((h) => BLOCKED.has((request.headers.get(h) ?? "").toUpperCase())))
    return Response.json({ ok: false, problem: "location", message: LOCATION } satisfies PreviewResponse, { headers });
  return Response.json(await previewOrder({ wallet, marketId, side, amountUsd, priceUsd }), { headers });
}
