"use client";

// How an order ended (screens D8 to D10): Filled, Partly filled, Not filled, and "Not confirmed yet" when we can't tell.
// Everything to read is there from the first frame; the celebration plays around it.
import type { CSSProperties } from "react";
import { theme, type MarkerCategory } from "@/theme";
import { CloseButton, Line, Lines, Scroll, View } from "@/components/Country/Views";
import { formatDollars, formatPrice } from "@/lib/trade";
import type { WalletState } from "@/components/Wallet/useWallet";
import TxLink from "./TxLink";
import type { OrderState } from "./useOrder";

const HEX = "polygon(50% 0,93.3% 25%,93.3% 75%,50% 100%,6.7% 75%,6.7% 25%)";
const COLOURS = (["politics", "sports", "weather", "economics", "culture", "esports"] satisfies MarkerCategory[]).map((c) => theme.category[c]);
const s = theme.surface;
const LOOK = {
  filled: { title: "Filled", fill: s.buyYes, edge: s.buyYesEdge, ink: theme.text.onDark, icon: "M9.5 15.6L5.4 11.5 3.6 13.3 9.5 19.2 20.4 8.3 18.6 6.5z" },
  partly: { title: "Partly filled", fill: s.partial, edge: s.partialEdge, ink: theme.text.ink, icon: "M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20z M12 5a7 7 0 0 1 0 14z" },
  none: { title: "Not filled", fill: s.info, edge: s.infoEdge, ink: theme.text.info, icon: "M5 11h14v2.4H5z" },
  unsure: { title: "Not confirmed yet", fill: s.info, edge: s.infoEdge, ink: theme.text.info, icon: "M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20z M12 4.6a7.4 7.4 0 1 1 0 14.8a7.4 7.4 0 1 1 0-14.8z M10.8 7h2.4v4.6l3.2 3.2-1.7 1.7-3.9-3.9z" },
};

/** 14 hexes thrown up and out of the badge. */
const CONFETTI = Array.from({ length: 14 }, (_, i) => {
  const a = -Math.PI / 2 + (i / 14 - 0.5) * Math.PI * 1.5;
  const d = 70 + ((i * 37) % 50);
  return {
    "--dx": `${Math.round(Math.cos(a) * d * 1.3)}px`, "--dy": `${Math.round(Math.sin(a) * d)}px`, "--r": `${(i % 2 ? 1 : -1) * (120 + i * 23)}deg`,
    width: 8 + (i % 3) * 3, height: 8 + (i % 3) * 3, background: COLOURS[i % 6], animationDelay: `${180 + (i % 4) * 20}ms`, clipPath: HEX,
  };
});

export default function OrderResult({ state, news, country, wallet, onDone, onRetry }: {
  state: Extract<OrderState, { step: "filled" | "failed" }>;
  /** It ended just now, on this panel. */
  news: boolean;
  country: string;
  wallet: WalletState;
  onDone: () => void;
  onRetry: () => void;
}) {
  const { order, signature } = state;
  const word = order.side.toUpperCase();
  const kind = state.step === "filled" ? (state.partly ? "partly" : "filled") : state.unsure ? "unsure" : "none";
  const look = LOOK[kind];
  const fill = state.step === "filled" ? state.fill : undefined;
  const back = state.returnedUsd ?? 0;
  const returned = back >= 0.005;
  const button = "flex w-full flex-none cursor-pointer items-center justify-center rounded-full";
  const navy = { background: s.navyButton, color: theme.text.onDark, ["--edge" as string]: s.navyButtonEdge, ["--edge-h" as string]: "5px" };
  return (
    <View from={null} testId="order-result" onEscape={onDone}>
      <div data-grip="" className="relative z-[1] flex flex-none justify-end max-sm:touch-none"><CloseButton testId="order-close" onClick={onDone} /></div>
      <Scroll className="-mt-[60px] gap-5 pt-[60px]">{/* up behind the close button, so confetti has room */}
        <div className="flex flex-none flex-col items-center gap-3 text-center sm:gap-3.5 sm:pt-2">
          <div className="relative h-[112px] w-[104px] max-[380px]:-my-3 max-[380px]:scale-75" aria-hidden="true">
            <span className="absolute left-0 top-2 size-[104px]" style={{ background: look.edge, clipPath: HEX }} />
            <span className={`absolute left-0 top-0 grid size-[104px] place-items-center ${news ? "pop" : ""}`} style={{ ["--pop-ms" as string]: "500ms", background: look.fill, clipPath: HEX }}>
              <svg width="50" height="50" viewBox="0 0 24 24"><path d={look.icon} fill={look.ink} fillRule="evenodd" /></svg>
            </span>
            {kind === "filled" && news && CONFETTI.map((c, i) => <span key={i} data-testid="confetti" className="confetti absolute left-[46px] top-[46px]" style={c as CSSProperties} />)}
          </div>
          <h2 className={`text-[32px] sm:mt-1.5 sm:text-[38px] ${news ? "rise" : ""}`} style={{ fontFamily: "var(--font-gabarito), sans-serif", fontWeight: 800, lineHeight: 1.05, letterSpacing: "-0.01em" }}>{look.title}</h2>
          <p role="status" className={`max-w-[330px] text-[15px] font-medium sm:text-base ${news ? "rise" : ""}`} style={{ ["--wait" as string]: "60ms", color: theme.text.inkQuiet, lineHeight: 1.45, textWrap: "pretty" }}>
            {state.step === "filled" ? `You bought ${fill ? `${fill.shares.toFixed(2)} ` : ""}${word} shares in “${order.market}”` : state.message}
          </p>
        </div>
        <Lines>
          {order.outcome && <Line label="Outcome" value={order.outcome} />}
          {kind !== "none" && <Line label="Side" value={fill ? `${word} at ${formatPrice(fill.priceUsd)}` : word} />}
          {fill && <Line label="Paid, fee included" value={formatDollars(fill.totalUsd)} />}
          {fill && <Line label={`Pays out if ${word}`} value={formatDollars(fill.shares)} colour={theme.text.yes} />}
          {kind === "none" && <Line label="Filled" value="0 shares" />}
          {returned && <div data-testid="order-returned"><Line label="Returned to your wallet" value={formatDollars(back)} colour={theme.text.yes} /></div>}
          {signature && <Line label="Transaction" value={<TxLink signature={signature} />} rule />}
        </Lines>
      </Scroll>
      <div className="flex flex-none flex-col gap-3 pb-1.5">
        {kind === "none" ? (
          <>
            <button type="button" data-testid="order-retry" onClick={onRetry} className={`press h-14 text-[17px] font-extrabold ${button}`} style={navy}>Try again</button>
            <button type="button" data-testid="order-done" onClick={onDone} className={`squish h-12 text-[15px] font-bold ${button}`} style={{ background: s.softButton }}>Back to {country}</button>
          </>
        ) : (
          <>
            <button type="button" data-testid="order-done" onClick={onDone} className={`press h-14 text-[17px] font-extrabold ${button}`} style={navy}>Done</button>
            {wallet.address && <button type="button" data-testid="view-position" onClick={() => wallet.showPositions({ marketId: order.marketId, side: order.side })} className={`squish h-12 text-[15px] font-bold ${button}`} style={{ background: s.softButton }}>See your positions</button>}
          </>
        )}
      </div>
    </View>
  );
}
