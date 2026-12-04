"use client";

// One real order, from Confirm to its outcome: build, one approval in the wallet, send, follow the fill.
// It lives with the page, not the trade panel, so closing the panel can't lose an order that is on its way.
// After a reload it only ever asks for the status again: the signed order is never kept, so it can't be sent twice.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BuildResponse, OrderRequest, OrderStatus, SubmitResponse } from "@/lib/trade";

const REBUILD_AFTER_MS = 45_000; // a slower approval is thrown away and the order is built again
const MAX_REBUILDS = 2;
const POLL_MS = 2_000;
const POLL_FOR_MS = 60_000;
const SLOW_POLL_MS = 10_000; // after a minute, keep looking quietly: the player must learn whether money moved
const GIVE_UP_MS = 5 * 60_000;
const SAVED = "globe.order";
const SAVED_FOR_MS = 10 * 60_000;

/** `outcome` is empty on a plain yes-or-no market. */
export type OrderDetails = OrderRequest & { market: string; outcome: string };
export const orderName = (o: OrderDetails) => (o.outcome ? `${o.outcome}, ${o.market}` : o.market);
export type OrderState = { order: OrderDetails; signature?: string } & (
  | { step: "preparing" | "approving" | "sending" | "waiting"; note?: string }
  | { step: "filled"; partly: boolean; fill?: OrderStatus["fill"]; returnedUsd?: number }
  | { step: "stopped"; message: string } // never sent: the player can go on from the review
  | { step: "failed"; message: string; returnedUsd?: number; unsure?: boolean } // sent, but not filled (unsure: not known yet)
);
export type OrderControl = {
  state: OrderState | null;
  running: boolean;
  fills: number; // goes up after each fill: balances and positions reload
  shown: boolean; // the trade panel is showing this order, so the page doesn't have to
  setShown: (on: boolean) => void;
  confirm: (order: OrderDetails) => void;
  cancel: () => void;
  clear: () => void;
};

type Saved = { order: OrderDetails; id: string; signature?: string; at: number };
const save = (s: Saved | null) => {
  try {
    if (s) localStorage.setItem(SAVED, JSON.stringify(s));
    else localStorage.removeItem(SAVED);
  } catch { /* storage blocked: the order still goes through, it just can't be followed after a reload */ }
};
const post = async <T,>(url: string, body: unknown): Promise<T> => {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
};
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const unsent = (message: string) => (/nothing was sent/i.test(message) ? message : `${message} Nothing was sent.`);
const RUNNING = ["preparing", "approving", "sending", "waiting"];

export function useOrder(sign: (wallet: string, transaction: string) => Promise<string>): OrderControl {
  const [state, setState] = useState<OrderState | null>(null);
  const [fills, setFills] = useState(0);
  const [shown, setShown] = useState(false);
  const run = useRef(0); // each order gets a number; an older one stops as soon as it notices
  const busy = useRef(false); // set synchronously, so a double tap can't start two
  const cancellable = useRef(false); // until the moment of sending

  const finish = useCallback((s: OrderState) => {
    busy.current = cancellable.current = false;
    save(null);
    setState(s);
  }, []);

  const follow = useCallback(async (mine: number, order: OrderDetails, id: string, signature?: string) => {
    const base = { order, signature };
    const since = Date.now();
    setState({ ...base, step: "waiting" });
    for (let unpriced = 0; ; ) {
      const age = Date.now() - since;
      await wait(age < POLL_FOR_MS ? POLL_MS : SLOW_POLL_MS);
      if (mine !== run.current) return;
      const s = await fetch(`/api/orders/status/${id}?wallet=${order.wallet}`)
        .then((r) => (r.ok ? (r.json() as Promise<OrderStatus>) : null), () => null);
      if (mine !== run.current) return;
      if (s && (s.state === "filled" || (s.state === "partly filled" && s.done))) {
        if ((!s.fill || !s.done) && unpriced++ < 5) continue; // the price, then what came back, arrive a moment after the fill
        setFills((n) => n + 1);
        return finish({ ...base, step: "filled", partly: s.state !== "filled", fill: s.fill, returnedUsd: s.returnedUsd });
      }
      if (s?.done) return finish({ ...base, step: "failed", message: s.message ?? "Your order didn't go through.", returnedUsd: s.returnedUsd });
      if (age > GIVE_UP_MS)
        return finish({ ...base, step: "failed", unsure: true, message: "We still can't confirm this order. Your money may be in it. Look at Your positions and your wallet's balance before trying again." });
      setState({
        ...base, step: "waiting",
        note: s?.state === "partly filled" ? "Part of it has filled. Waiting for the rest."
          : age > POLL_FOR_MS ? "This is taking longer than usual. You can close this: we'll keep checking." : undefined,
      });
    }
  }, [finish]);

  const confirm = useCallback(async (order: OrderDetails) => {
    if (busy.current) return;
    busy.current = cancellable.current = true;
    const mine = ++run.current;
    const stop = (message: string) => finish({ order, step: "stopped", message: unsent(message) });
    const { wallet, marketId, side, amountUsd } = order;
    let built: Extract<BuildResponse, { ok: true }>;
    let signedTransaction: string;
    for (let rebuilds = 0; ; rebuilds++) {
      const note = rebuilds ? "That took a while, so we refreshed your order. The earlier approval was not used." : undefined;
      setState({ order, step: "preparing", note });
      const b = await post<BuildResponse>("/api/orders/build", { wallet, marketId, side, amountUsd }).catch(() => null);
      if (mine !== run.current) return;
      if (!b) return stop("We couldn't prepare your order just now.");
      if (!b.ok) return stop(b.message);
      built = b;
      setState({ order, step: "approving", note });
      const asked = Date.now();
      try {
        signedTransaction = await sign(wallet, b.transaction);
      } catch (err) {
        if (mine !== run.current) return;
        const e = err as { code?: number; message?: string } | null;
        const rejected = e?.code === 4001 || /reject|cancel|denied|declined|closed/i.test(e?.message ?? "");
        return stop(rejected ? "You cancelled." : "Your wallet didn't approve the order.");
      }
      if (mine !== run.current) return; // cancelled here meanwhile: the late approval is thrown away
      if (Date.now() - asked <= REBUILD_AFTER_MS) break;
      if (rebuilds >= MAX_REBUILDS) return stop("The approval kept taking too long.");
    }

    cancellable.current = false;
    setState({ order, step: "sending" });
    save({ order, id: built.id, at: Date.now() }); // before sending: a reload from here on follows, never sends
    const sent = await post<SubmitResponse>("/api/orders/submit", { id: built.id, wallet, signedTransaction }).catch(() => null);
    if (mine !== run.current) return;
    if (sent && !sent.ok) return stop(sent.message);
    // No answer is not a no: it may have been sent, so the status decides.
    if (sent) save({ order, id: built.id, signature: sent.signature, at: Date.now() });
    void follow(mine, order, built.id, sent?.signature);
  }, [finish, follow, sign]);

  useEffect(() => {
    let saved: Saved | null = null;
    try { saved = JSON.parse(localStorage.getItem(SAVED) ?? "null"); } catch { /* unreadable */ }
    if (saved && Date.now() - saved.at < SAVED_FOR_MS) {
      busy.current = true;
      void follow(++run.current, saved.order, saved.id, saved.signature);
    } else if (saved) save(null);
    return () => { run.current++; busy.current = false; };
  }, [follow]);

  const cancel = useCallback(() => {
    if (!cancellable.current) return;
    run.current++;
    busy.current = cancellable.current = false;
    setState((s) => s && { order: s.order, step: "stopped", message: "You cancelled. Nothing was sent." });
  }, []);
  const clear = useCallback(() => setState((s) => (s && RUNNING.includes(s.step) ? s : null)), []);

  return useMemo(
    () => ({ state, running: !!state && RUNNING.includes(state.step), fills, shown, setShown, confirm, cancel, clear }),
    [state, fills, shown, confirm, cancel, clear],
  );
}

/** What is happening, in plain words. */
export const STEP_TEXT = {
  preparing: "Preparing your order",
  approving: "Approve in your wallet",
  sending: "Sending",
  waiting: "Waiting for the fill",
} as const;
