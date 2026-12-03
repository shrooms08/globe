// Validates an order sent by the browser. Nothing in it is trusted beyond its format and range.
import { MAX_ORDER_USD, MIN_ORDER_USD, type OrderRequest } from "../lib/trade.ts";
import { isAddress } from "./solana.ts";

export const NO_STORE = { "Cache-Control": "no-store" };
export const readBody = (request: Request): Promise<Record<string, unknown>> =>
  request.json().then((b) => (b && typeof b === "object" ? b : {}), () => ({}));

export function readOrder({ wallet, marketId, side, amountUsd }: Record<string, unknown>): OrderRequest | null {
  const valid =
    isAddress(wallet) &&
    typeof marketId === "string" && /^[\w-]{1,100}$/.test(marketId) &&
    (side === "yes" || side === "no") &&
    typeof amountUsd === "number" && amountUsd >= MIN_ORDER_USD && amountUsd <= MAX_ORDER_USD;
  return valid ? { wallet, marketId, side, amountUsd } : null;
}
