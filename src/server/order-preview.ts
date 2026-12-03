// Order preview: asks Jupiter to build the order, keeps only the readable numbers and drops the transaction.
// Nothing is signed or sent to the chain, and the transaction is never returned, logged or stored.

import { formatDollars, formatPrice, type OrderPreview, type PreviewProblem, type PreviewRequest, type PreviewResponse } from "../lib/trade.ts";
import { buildOrder, fetchTradingStatus, JupiterError, jupiterQueue } from "./jupiter.ts";
import { DEPOSIT_TOKENS, walletBalances } from "./solana.ts";
import { getData } from "./store.ts";

const EXPIRES_S = 45;
const MAX_WAITING = 8;
const STATUS_TTL_MS = 10_000;
// Opening a new order: network fee plus rent for the new accounts. Measured by simulating a real $5 order
// (0.00738 SOL); the docs give no figure.
const NETWORK_COST_SOL = 0.0075;
// The order request has no price-cap field: Jupiter sets the cap and returns it (maxBuyPriceUsd). A preview whose cap
// is further than this above the price the player saw is refused.
const tolerance = (price: number) => Math.max(0.01, price * 0.02);

const problem = (kind: PreviewProblem, message: string): PreviewResponse => ({ ok: false, problem: kind, message });
const CLOSED = "This market has closed, so it can't be traded any more.";
export const LOCATION = "Trading isn't available where you are. You can still look around and follow the prices.";
const BUSY = "Jupiter is busy right now. Try again in a moment.";

let status: { at: number; active: boolean } | null = null;
async function tradingActive() {
  if (!status || Date.now() - status.at > STATUS_TTL_MS)
    status = { at: Date.now(), active: (await fetchTradingStatus("order")).trading_active };
  return status.active;
}

async function findMarket(marketId: string) {
  for (const c of Object.values((await getData()).countries))
    for (const event of c.events) {
      const market = event.markets.find((m) => m.marketId === marketId);
      if (market) return { event, market };
    }
  return null;
}

/** Jupiter's refusal, in one plain sentence. The real reason goes to the server log. */
function refusal(err: unknown): PreviewResponse {
  const { status: code, body } = err instanceof JupiterError ? err : { status: null, body: "" };
  console.error("[preview]", err instanceof Error ? err.message : "failed");
  if (code === null || code === 429 || code >= 500) return problem("busy", BUSY);
  if (code === 451 || /\b(country|region|jurisdiction|geo\w*|location)\b/i.test(body)) return problem("location", LOCATION);
  if (/insufficient/i.test(body)) return problem("funds", "This wallet doesn't have enough to place this order.");
  if (/closed|not open|not active|resolved|expired|not found/i.test(body)) return problem("closed", CLOSED);
  if (/paused|halted|trading.*(disabled|inactive)/i.test(body)) return problem("paused", "Trading is paused right now. Try again later.");
  return problem("refused", "Jupiter couldn't prepare this order. Try a different amount, or try again later.");
}

export async function previewOrder(req: PreviewRequest): Promise<PreviewResponse> {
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

  let order: any;
  try {
    ({ order } = await buildOrder({
      ownerPubkey: req.wallet,
      marketId: req.marketId,
      isYes: req.side === "yes",
      isBuy: true,
      depositAmount: String(Math.round(req.amountUsd * 100) * 10_000), // 6 decimals
      depositMint: token.mint,
    }));
  } catch (err) {
    return refusal(err);
  }

  const usd = (v: unknown) => Number(v) / 1e6;
  const maxPriceUsd = usd(order?.maxBuyPriceUsd ?? NaN);
  const preview: OrderPreview = {
    market: found.event.title,
    outcome: found.market.title,
    side: req.side,
    shares: Number(order?.contractsDecimal),
    maxPriceUsd,
    feeUsd: usd(order?.estimatedTotalFeeUsd),
    totalUsd: req.amountUsd,
    payoutUsd: usd(order?.payoutUsd),
    token: token.symbol,
    networkCostSol: NETWORK_COST_SOL,
    expiresInSeconds: EXPIRES_S,
  };
  if (![preview.shares, maxPriceUsd, preview.feeUsd, preview.payoutUsd].every((n) => Number.isFinite(n) && n >= 0) || !(preview.shares > 0)) {
    console.error("[preview] order response is missing numbers; fields:", Object.keys(order ?? {}).join(","));
    return problem("refused", "Jupiter couldn't confirm a price limit for this order, so we stopped here.");
  }
  if (maxPriceUsd > req.priceUsd + tolerance(req.priceUsd))
    return problem("price", `The price has moved: this order could now cost up to ${formatPrice(maxPriceUsd)} a share, not ${formatPrice(req.priceUsd)}.`);
  return { ok: true, preview };
}
