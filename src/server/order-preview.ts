// The checks every order passes before Jupiter builds it, and the order preview. A preview keeps only the readable
// numbers and drops the transaction: it is never returned, logged or stored. Real orders are in orders.ts.

import { formatDollars, formatPrice, type OrderPreview, type OrderRequest, type PreviewRequest, type PreviewResponse, type Problem } from "../lib/trade.ts";
import { buildOrder, fetchTradingStatus, jupiterQueue, type JupiterError } from "./jupiter.ts";
import { DEPOSIT_TOKENS, walletBalances } from "./solana.ts";
import { getData } from "./store.ts";

const EXPIRES_S = 45;
export const MAX_WAITING = 8;
const STATUS_TTL_MS = 10_000;
// Opening a new order: network fee plus rent for the new accounts. Measured by simulating a real $5 order
// (0.00738 SOL); the docs give no figure.
const NETWORK_COST_SOL = 0.0075;
// The order request has no price-cap field: Jupiter sets the cap and returns it (maxBuyPriceUsd). A preview whose cap
// is further than this above the price the player saw is refused, and the order built on Confirm can't exceed the cap
// the player reviewed by more than this either.
const tolerance = (price: number) => Math.max(0.01, price * 0.02);

const REVIEWED_MS = 5 * 60_000; // long enough to rebuild after a slow approval
const shared = globalThis as typeof globalThis & { __reviewed?: Map<string, { at: number; limit: number }> };
const reviewed = (shared.__reviewed ??= new Map());
const reviewKey = (o: OrderRequest) => [o.wallet, o.marketId, o.side, Math.round(o.amountUsd * 100)].join("|");

/** The highest price per share this player agreed to for this exact order, or null if they haven't reviewed it. */
export function reviewedLimit(o: OrderRequest): number | null {
  const now = Date.now();
  for (const [k, v] of reviewed) if (now - v.at > REVIEWED_MS) reviewed.delete(k);
  return reviewed.get(reviewKey(o))?.limit ?? null;
}

export const problem = (kind: Problem["problem"], message: string): Problem => ({ ok: false, problem: kind, message });
export const CLOSED = "This market has closed, so it can't be traded any more.";

export const LOCATION = "Trading isn't available where you are. You can still look around and follow the prices.";
const BUSY = "Jupiter is busy right now. Try again in a moment.";

let status: { at: number; active: boolean } | null = null;
async function tradingActive() {
  if (!status || Date.now() - status.at > STATUS_TTL_MS)
    status = { at: Date.now(), active: (await fetchTradingStatus("order")).trading_active };
  return status.active;
}

export async function findMarket(marketId: string) {
  for (const c of Object.values((await getData()).countries))
    for (const event of c.events) {
      const market = event.markets.find((m) => m.marketId === marketId);
      if (market) return { event, market };
    }
  return null;
}

/** Jupiter's refusal, in one plain sentence. The real reason goes to the server log. */
export function refusal(err: unknown): Problem {
  const { status: code = null, body = "" } = err as Partial<JupiterError>;
  console.error("[order]", err instanceof Error ? err.message : "failed");
  if (code === null || code === 429 || code >= 500) return problem("busy", BUSY);
  if (code === 451 || /\b(country|region|jurisdiction|geo\w*|location)\b/i.test(body)) return problem("location", LOCATION);
  if (/insufficient/i.test(body)) return problem("funds", "This wallet doesn't have enough to place this order.");
  if (/closed|not open|not active|resolved|expired|not found/i.test(body)) return problem("closed", CLOSED);
  if (/paused|halted|trading.*(disabled|inactive)/i.test(body)) return problem("paused", "Trading is paused right now. Try again later.");
  return problem("refused", "Jupiter couldn't prepare this order. Try a different amount, or try again later.");
}

/**
 * Trading open, market known, enough money, order built, and its price cap at or under `limit`. Returns Jupiter's whole
 * response, transaction included.
 */
export async function checkedBuild(req: OrderRequest, limit: number, seen = limit) {
  if (jupiterQueue.waiting("order") >= MAX_WAITING) return problem("busy", BUSY);
  try {
    if (!(await tradingActive())) return problem("paused", "Trading is paused right now. Try again later.");
  } catch (err) {
    return refusal(err);
  }
  const found = await findMarket(req.marketId);
  if (!found) return problem("closed", CLOSED);

  // An order that can't be paid for never reaches Jupiter's order endpoint.
  let wallet;
  try {
    wallet = await walletBalances(req.wallet);
  } catch (err) {
    console.error("[preview]", (err as Error).message);
    return problem("busy", "We couldn't read your wallet's balance. Try again in a moment.");
  }
  const token = DEPOSIT_TOKENS.find((_, i) => wallet.tokens[i].balance >= req.amountUsd);
  if (!token) {
    const has = wallet.tokens.map((t) => `${t.balance.toFixed(2)} ${t.symbol}`).join(" and ");
    return problem("funds", `You need ${formatDollars(req.amountUsd)} in USDC or JupUSD. This wallet has ${has}.`);
  }
  if (wallet.sol < NETWORK_COST_SOL)
    return problem("sol", `You need about ${NETWORK_COST_SOL} SOL for network costs. This wallet has ${wallet.sol.toFixed(4)} SOL.`);

  let built: any;
  try {
    built = await buildOrder({
      ownerPubkey: req.wallet,
      marketId: req.marketId,
      isYes: req.side === "yes",
      isBuy: true,
      depositAmount: String(Math.round(req.amountUsd * 100) * 10_000), // 6 decimals
      depositMint: token.mint,
    });
  } catch (err) {
    return refusal(err);
  }

  const { order } = built;
  const usd = (v: unknown) => Number(v ?? NaN) / 1e6;
  const numbers = {
    shares: Number(order?.contractsDecimal),
    cap: usd(order?.maxBuyPriceUsd),
    feeUsd: usd(order?.estimatedTotalFeeUsd),
    payoutUsd: usd(order?.payoutUsd),
  };
  if (!Object.values(numbers).every((n) => Number.isFinite(n) && n >= 0) || !(numbers.shares > 0)) {
    console.error("[order] response is missing numbers; fields:", Object.keys(order ?? {}).join(","));
    return problem("refused", "Jupiter couldn't confirm a price limit for this order, so we stopped here.");
  }
  if (numbers.cap > limit)
    return problem("price", `The price has moved: this order could now cost up to ${formatPrice(numbers.cap)} a share, not ${formatPrice(seen)}.`);
  return { ok: true as const, built, numbers, token, ...found };
}

export async function previewOrder(req: PreviewRequest): Promise<PreviewResponse> {
  const b = await checkedBuild(req, req.priceUsd + tolerance(req.priceUsd), req.priceUsd);
  if (!b.ok) return b;
  // The price can tick between review and Confirm, so the limit shown is the one Confirm will hold the order to.
  const limit = Math.min(1, b.numbers.cap + tolerance(b.numbers.cap));
  reviewed.set(reviewKey(req), { at: Date.now(), limit });
  const preview: OrderPreview = {
    market: b.event.title,
    outcome: b.market.title,
    side: req.side,
    shares: b.numbers.shares,
    maxPriceUsd: limit,
    feeUsd: b.numbers.feeUsd,
    totalUsd: req.amountUsd,
    payoutUsd: b.numbers.payoutUsd,
    token: b.token.symbol,
    networkCostSol: NETWORK_COST_SOL,
    expiresInSeconds: EXPIRES_S,
  };
  return { ok: true, preview };
}
