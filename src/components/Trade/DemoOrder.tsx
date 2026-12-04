"use client";

// Development only (HomeScreen leaves it out of production): /?demo=filled, /?demo=partial and /?demo=none open France and
// play an order's steps and that outcome with made-up numbers. No wallet, and no order route is ever called.
import { useEffect, useRef } from "react";
import type { DemoProps } from "@/components/Home/HomeScreen";
import { isPlainYes } from "@/lib/outcomes";
import type { OrderPreview } from "@/lib/trade";
import type { OrderState } from "./useOrder";

const COUNTRY = "FR";
const AMOUNT = 25;
const SIGNATURE = "DemoNotARealTransactionDemo";

export default function DemoOrder({ data, onDemo, onOpen }: DemoProps) {
  const latest = useRef({ data, onDemo, onOpen });
  latest.current = { data, onDemo, onOpen };
  useEffect(() => {
    const ending = new URLSearchParams(window.location.search).get("demo");
    const event = latest.current.data.countries.find((c) => c.code === COUNTRY)?.topEvents.find((e) => e.markets[0]?.yesPriceUsd);
    if (!event || (ending !== "filled" && ending !== "partial" && ending !== "none")) return;
    const market = event.markets[0];
    const price = market.yesPriceUsd;
    const shares = AMOUNT / price;
    const order = { wallet: "demo", marketId: market.marketId, side: "yes" as const, amountUsd: AMOUNT, market: event.title, outcome: isPlainYes(market.title) ? "" : market.title };
    const preview: OrderPreview = {
      market: event.title, outcome: market.title, side: "yes", shares, maxPriceUsd: price + 0.02, feeUsd: 0.5, totalUsd: AMOUNT, payoutUsd: shares, token: "USDC", networkCostSol: 0.0075, expiresInSeconds: 45,
    };
    const fill = (part: number) => ({ shares: shares * part, priceUsd: price, totalUsd: AMOUNT * part });
    const steps: [number, OrderState][] = [
      [1800, { order, step: "preparing" }], // longer than in practice: the planet is still on its way
      [1800, { order, step: "approving" }],
      [900, { order, step: "sending" }],
      [1300, { order, step: "waiting", signature: SIGNATURE }],
      [0, ending === "filled" ? { order, step: "filled", partly: false, signature: SIGNATURE, fill: fill(1) }
        : ending === "partial" ? { order, step: "filled", partly: true, signature: SIGNATURE, fill: fill(0.56), returnedUsd: AMOUNT * 0.44 }
        : { order, step: "failed", signature: SIGNATURE, message: "Nothing was bought.", returnedUsd: AMOUNT }],
    ];
    let timer: ReturnType<typeof setTimeout>;
    const stop = () => { clearTimeout(timer); latest.current.onDemo(null); };
    const play = (i: number) => {
      const [ms, state] = steps[i];
      const running = i < steps.length - 1;
      latest.current.onDemo({
        order: { state, running, clear: () => { if (!running) stop(); }, cancel: stop, confirm: () => {} },
        wallet: { address: "demo", showPositions: () => {} },
        trade: { event, market, side: "yes", preview },
      });
      if (running) timer = setTimeout(() => play(i + 1), ms);
    };
    play(0);
    latest.current.onOpen(COUNTRY);
    return () => clearTimeout(timer);
  }, []);
  return null;
}
