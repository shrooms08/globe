// Shared by the trade panel and the server: request/response shapes and the numbers both sides must agree on.

export const MIN_ORDER_USD = 5;
export const MAX_ORDER_USD = 100;

export type Side = "yes" | "no";

/** GET /api/wallet/[address] */
export type WalletBalances = { address: string; sol: number; tokens: { symbol: string; balance: number }[] };

/** POST /api/orders/preview. `priceUsd` is the price the player was looking at. */
export type OrderRequest = { wallet: string; marketId: string; side: Side; amountUsd: number };
export type PreviewRequest = OrderRequest & { priceUsd: number };

/** Only readable details: the transaction Jupiter builds never leaves the server. */
export type OrderPreview = {
  market: string;
  outcome: string;
  side: Side;
  shares: number;
  maxPriceUsd: number; // the server never builds an order that could fill above this
  feeUsd: number;
  totalUsd: number; // what leaves the wallet, fee included
  payoutUsd: number; // if the chosen side wins
  token: string;
  networkCostSol: number;
  expiresInSeconds: number;
};

export type Problem = {
  ok: false;
  problem: "funds" | "sol" | "paused" | "closed" | "location" | "price" | "busy" | "refused" | "inflight" | "invalid";
  message: string;
};
export type PreviewResponse = { ok: true; preview: OrderPreview } | Problem;

/** POST /api/orders/build: an unsigned transaction for the wallet to sign, and the order's id. */
export type BuildResponse = { ok: true; id: string; transaction: string } | Problem;

/** POST /api/orders/submit. ok means it was handed to Jupiter: the outcome comes from the status route. */
export type SubmitRequest = { id: string; wallet: string; signedTransaction: string };
export type SubmitResponse = { ok: true; id: string; signature: string } | Problem;

/** GET /api/orders/status/[id] */
export type OrderStatus = {
  state: "pending" | "partly filled" | "filled" | "failed" | "expired";
  done: boolean; // nothing more will happen to this order
  message?: string; // for failed and expired: what happened, and whether money moved
  fill?: { shares: number; priceUsd: number; totalUsd: number };
  returnedUsd?: number; // the part that wasn't used and went back to the wallet
};

/** GET /api/positions/[address] */
export type Position = {
  id: string;
  marketId: string;
  market: string;
  outcome: string;
  side: Side;
  shares: number;
  avgPriceUsd: number;
  valueUsd: number | null; // null once the market has closed
};

export const BROWSING_ONLY = "Trading isn't available in your region. Prices, volumes and every market stay open to explore.";

/** What a price means: whole cents, whole percent. */
export function explainPrice(usd: number, side: Side): string {
  const n = Math.round(usd * 100);
  const it = side === "no" ? "NO" : "this";
  const means = usd > 0.99 ? `Over 99¢ means the market sees ${it} as almost certain`
    : usd < 0.01 ? `Under 1¢ means the market sees ${it} as very unlikely`
    : `${n}¢ means the market sees about ${/^(8.?|11|18)$/.test(String(n)) ? "an" : "a"} ${n}% chance${side === "no" ? " of NO" : ""}`;
  return `${means}. Each share pays $1 if you are right.`;
}

/** 95.4¢: one decimal when it matters. */
export const formatPrice = (usd: number) => `${Math.round(usd * 1000) / 10}¢`;
export const formatDollars = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
