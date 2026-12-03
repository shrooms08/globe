// Shared by the trade panel and the server: request/response shapes and the numbers both sides must agree on.

export const MIN_ORDER_USD = 5;
export const MAX_ORDER_USD = 100_000;

export type Side = "yes" | "no";

/** GET /api/wallet/[address] */
export type WalletBalances = { address: string; sol: number; tokens: { symbol: string; balance: number }[] };

/** POST /api/orders/preview. `priceUsd` is the price the player was looking at. */
export type PreviewRequest = { wallet: string; marketId: string; side: Side; amountUsd: number; priceUsd: number };

/** Only readable details: the transaction Jupiter builds never leaves the server. */
export type OrderPreview = {
  market: string;
  outcome: string;
  side: Side;
  shares: number;
  maxPriceUsd: number; // the order cannot fill above this
  feeUsd: number;
  totalUsd: number; // what leaves the wallet, fee included
  payoutUsd: number; // if the chosen side wins
  token: string;
  networkCostSol: number;
  expiresInSeconds: number;
};

export type PreviewProblem = "funds" | "sol" | "paused" | "closed" | "location" | "price" | "busy" | "refused";
export type PreviewResponse =
  | { ok: true; preview: OrderPreview }
  | { ok: false; problem: PreviewProblem; message: string };

/** 95.4¢: one decimal when it matters. */
export const formatPrice = (usd: number) => `${Math.round(usd * 1000) / 10}¢`;
export const formatDollars = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
