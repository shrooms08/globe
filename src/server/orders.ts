// Real orders: build one for the wallet to sign, send the signed one to Jupiter, follow it, and list positions.
// This server never holds a key and never signs. It only forwards a transaction it built itself in the last 90 seconds,
// signed by the wallet it was built for, with not one byte of the message changed.

import crypto from "node:crypto";
import type { BuildResponse, OrderRequest, OrderStatus, Position, SubmitRequest, SubmitResponse } from "../lib/trade.ts";
import { executeOrder, fetchHistory, fetchMarket, fetchOrderStatus, fetchPositions, jupiterQueue, type JupiterError } from "./jupiter.ts";
import { CLOSED, checkedBuild, findMarket, MAX_WAITING, problem, refusal, reviewedLimit } from "./order-preview.ts";
import { rpc, toBase58 } from "./solana.ts";

const VALID_MS = 90_000; // a built order can be sent for this long
const KEEP_SENT_MS = 15 * 60_000; // sent orders are remembered for their status
const POSITIONS_TTL_MS = 10_000;
const WHOLE = 0.99; // this share of the order counts as filled

type Order = OrderRequest & {
  id: string; // Jupiter's order account, unique per build
  builtAt: number;
  messageHash: string;
  context: unknown; // execution.context, passed unchanged to POST /execute
  lastValidBlockHeight: number;
  signature?: string; // set the moment it is sent
  done?: boolean;
};
const shared = globalThis as typeof globalThis & {
  __orders?: Map<string, Order>;
  __positions?: Map<string, { at: number; list: Promise<Position[]> }>;
  __orderStatus?: Map<string, Promise<OrderStatus>>;
};
const orders = (shared.__orders ??= new Map());
const positionsCache = (shared.__positions ??= new Map());
const statusReads = (shared.__orderStatus ??= new Map());

const usd = (v: unknown) => Number(v ?? 0) / 1e6;
const sha256 = (b: Uint8Array) => crypto.createHash("sha256").update(b).digest("hex");
const INFLIGHT = "You already have an order going through. Wait for it to finish first.";

/** Split a serialized transaction into signatures, message and the accounts that must sign. */
function readTransaction(base64: string) {
  const b = Buffer.from(base64, "base64");
  let o = 0;
  const count = () => { // Solana's compact length
    let n = 0;
    for (let shift = 0; ; shift += 7) {
      const x = b[o++];
      if (x === undefined || shift > 14) throw new Error("malformed transaction");
      n |= (x & 0x7f) << shift;
      if (!(x & 0x80)) return n;
    }
  };
  const signatures = Array.from({ length: count() }, () => b.subarray(o, (o += 64)));
  const message = b.subarray(o);
  if (message[0] & 0x80) o++; // versioned message
  const required = b[o];
  o += 3;
  const signers = Array.from({ length: count() }, () => b.subarray(o, (o += 32))).slice(0, required);
  if (signatures.length !== required || signers.some((s) => s.length !== 32)) throw new Error("malformed transaction");
  return { signatures, message, signers };
}

const signedBy = (key: Uint8Array, message: Uint8Array, signature: Uint8Array) =>
  crypto.verify(null, message, { key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), key]), format: "der", type: "spki" }, signature);

function inFlight(wallet: string, except?: string) {
  const now = Date.now();
  for (const [id, x] of orders) if (now - x.builtAt > (x.signature ? KEEP_SENT_MS : VALID_MS * 2)) orders.delete(id);
  return [...orders.values()].some((x) => x.wallet === wallet && x.id !== except && x.signature && !x.done && now - x.builtAt < VALID_MS * 2);
}

export async function buildRealOrder(req: OrderRequest): Promise<BuildResponse> {
  if (inFlight(req.wallet)) return problem("inflight", INFLIGHT);
  const limit = reviewedLimit(req);
  if (limit === null) return problem("invalid", "Review this order again before confirming it.");
  let b, market;
  try {
    [b, market] = await Promise.all([checkedBuild(req, limit), fetchMarket(req.marketId)]);
  } catch (err) {
    return refusal(err);
  }
  if (!b.ok) return b;
  if (market?.status !== "open") return problem("closed", CLOSED);
  const { transaction, txMeta, execution, order } = b.built;
  try {
    const { message, signers } = readTransaction(transaction);
    if (!signers.some((s) => toBase58(s) === req.wallet) || !order.orderPubkey || !execution?.context) throw new Error("unexpected order shape");
    orders.set(order.orderPubkey, {
      ...req, id: order.orderPubkey, builtAt: Date.now(), messageHash: sha256(message),
      context: execution.context, lastValidBlockHeight: txMeta.lastValidBlockHeight,
    });
  } catch (err) {
    console.error("[order]", (err as Error).message);
    return problem("refused", "Jupiter couldn't prepare this order. Try again in a moment.");
  }
  return { ok: true, id: order.orderPubkey, transaction };
}

export async function submitOrder(req: SubmitRequest): Promise<SubmitResponse> {
  const order = orders.get(req.id);
  if (!order || (!order.signature && Date.now() - order.builtAt > VALID_MS))
    return problem("invalid", "This order has expired. Nothing was sent. Review it again.");
  if (order.wallet !== req.wallet) return problem("invalid", "This order belongs to a different wallet. Nothing was sent.");
  let signature: string;
  try {
    const { signatures, message, signers } = readTransaction(req.signedTransaction);
    if (sha256(message) !== order.messageHash) return problem("invalid", "Your wallet changed the order, so we didn't send it. Nothing was sent.");
    const i = signers.findIndex((s) => toBase58(s) === order.wallet);
    if (!signedBy(signers[i], message, signatures[i])) return problem("invalid", "This order wasn't signed by your wallet. Nothing was sent.");
    signature = toBase58(signatures[0]); // a transaction is named after its first signature
  } catch {
    return problem("invalid", "We couldn't read the signed order. Nothing was sent.");
  }
  if (order.signature) return { ok: true, id: order.id, signature: order.signature }; // a repeat: already sent once
  if (inFlight(order.wallet, order.id)) return problem("inflight", INFLIGHT);

  order.signature = signature; // before anything is awaited, so a second request can't send it again
  try {
    const result = await executeOrder(req.signedTransaction, order.context);
    if (result?.status !== "Success") console.error("[order] execute:", result?.status, String(result?.error ?? "").slice(0, 200));
  } catch (err) {
    console.error("[order]", (err as Error).message);
  }
  // Even after an error it may have reached Solana. The status route finds out for certain.
  return { ok: true, id: order.id, signature };
}

async function readStatus(id: string, asked: string): Promise<OrderStatus> {
  const order = orders.get(id);
  const wallet = order?.wallet ?? asked; // after a server restart only the browser still knows
  const end = (s: OrderStatus): OrderStatus => {
    if (order) order.done = true;
    positionsCache.delete(wallet);
    return s;
  };
  let known: any = null;
  try {
    known = await fetchOrderStatus(id);
  } catch (err) {
    const { status } = err as JupiterError;
    if (status !== 404 && status !== 400) return { state: "pending", done: false };
  }

  if (!known) {
    // Jupiter hasn't seen it. Ask Solana whether the transaction landed, failed, or can no longer land.
    if (!order) return { state: "pending", done: false };
    if (!order.signature)
      return Date.now() - order.builtAt > VALID_MS
        ? end({ state: "expired", done: true, message: "Your order was never sent. No money moved." })
        : { state: "pending", done: false };
    try {
      const height = await rpc("getBlockHeight", [{ commitment: "confirmed" }]); // first: the order matters
      const found = (await rpc("getSignatureStatuses", [[order.signature], { searchTransactionHistory: true }])).value[0];
      if (found?.err) return end({ state: "failed", done: true, message: "Solana rejected the order. No money moved, apart from a tiny network fee." });
      if (!found && height > order.lastValidBlockHeight + 20)
        return end({ state: "expired", done: true, message: "Your order didn't reach Solana in time. No money moved." });
    } catch { /* unknown for now: the next read tries again */ }
    return { state: "pending", done: false };
  }

  const closed = known.latestEventType === "order_closed";
  const state = String(known.status).toLowerCase().replace(/[^a-z]/g, "");
  if (state !== "filled" && state !== "failed" && state !== "partiallyfilled" && !closed) return { state: "pending", done: false };
  const events: any[] = await fetchHistory(wallet).then((h) => h.data.filter((e: any) => e.orderPubkey === id), () => []);
  const fills = events.filter((e) => e.eventType === "order_filled");
  const shares = fills.reduce((n, e) => n + Number(e.filledContractsDecimal), 0);
  const cost = fills.reduce((n, e) => n + usd(e.totalCostUsd), 0);
  const fill = shares > 0 ? { shares, priceUsd: cost / shares, totalUsd: cost + fills.reduce((n, e) => n + usd(e.feeUsd), 0) } : undefined;

  // What wasn't used goes back when the order closes.
  const last = events.find((e) => e.eventType === "order_failed" || e.eventType === "order_closed");
  const returnedUsd = usd(last?.transferAmountToken);
  if (state === "failed" || (last && !fill)) {
    const unsure = " Your money went into the order when you approved it, and we can't confirm its return yet. Check your wallet's balance in a minute.";
    return end({ state: "failed", done: true, returnedUsd, message: `Nothing was bought.${returnedUsd > 0 ? "" : unsure}` });
  }
  // Jupiter calls 4.91 of 4.92 shares "partially filled". To a player that is filled.
  const whole = state === "filled" || shares >= Number(events[0]?.contractsDecimal) * WHOLE;
  const result: OrderStatus = { state: whole ? "filled" : "partly filled", done: closed, fill, returnedUsd };
  return closed || (state === "filled" && fill) ? end(result) : result;
}

/** One read at a time per order, shared by everyone asking. */
export function orderStatus(id: string, wallet: string): Promise<OrderStatus> {
  let read = statusReads.get(id);
  if (!read && jupiterQueue.waiting("order") >= MAX_WAITING) return Promise.resolve({ state: "pending", done: false });
  if (!read) statusReads.set(id, (read = readStatus(id, wallet).finally(() => statusReads.delete(id))));
  return read;
}

async function readPositions(owner: string): Promise<Position[]> {
  const { data } = await fetchPositions(owner);
  const open = data.filter((p: any) => Number(p.contractsDecimal) > 0 && !p.claimed);
  return Promise.all(
    open.map(async (p: any): Promise<Position> => ({
      id: p.pubkey,
      marketId: p.marketId,
      market: p.eventMetadata?.title ?? "",
      outcome: (await findMarket(p.marketId))?.market.title ?? p.marketMetadata?.title ?? "", // our fuller name, if we list it
      side: p.isYes ? "yes" : "no",
      shares: Number(p.contractsDecimal),
      avgPriceUsd: usd(p.avgPriceUsd),
      valueUsd: p.valueUsd === null ? null : usd(p.valueUsd),
    })),
  );
}

/** Open prediction positions, cached for 10 seconds per wallet. */
export function positions(owner: string): Promise<Position[]> {
  const now = Date.now();
  for (const [a, e] of positionsCache) if (now - e.at > POSITIONS_TTL_MS) positionsCache.delete(a);
  let entry = positionsCache.get(owner);
  if (!entry) {
    entry = { at: now, list: readPositions(owner) };
    positionsCache.set(owner, entry);
    entry.list.catch(() => positionsCache.delete(owner));
  }
  return entry.list;
}
