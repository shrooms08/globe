"use client";

// The trade panel while an order is under way, and its outcome (receipt: screen "04c Trade confirmed").
import { theme } from "@/theme";
import { formatDollars, formatPrice } from "@/lib/trade";
import type { WalletState } from "@/components/Wallet/useWallet";
import { orderName, STEP_TEXT, type OrderControl, type OrderState } from "./useOrder";

const GABARITO = "var(--font-gabarito), sans-serif";
const STEPS = Object.keys(STEP_TEXT) as (keyof typeof STEP_TEXT)[];
const CHECK = "M9.5 15.6L5.4 11.5 3.6 13.3 9.5 19.2 20.4 8.3 18.6 6.5z";
const CROSS = "M6.4 5L12 10.6 17.6 5 19 6.4 13.4 12 19 17.6 17.6 19 12 13.4 6.4 19 5 17.6 10.6 12 5 6.4z";

const TxLink = ({ signature }: { signature: string }) => (
  <a data-testid="tx-link" href={`https://solscan.io/tx/${signature}`} target="_blank" rel="noreferrer" className="font-bold" style={{ color: theme.text.link }}>
    {signature.slice(0, 4)}…{signature.slice(-4)} ↗
  </a>
);

export default function OrderView({ state, control, wallet, onDone }: { state: Exclude<OrderState, { step: "stopped" }>; control: OrderControl; wallet: WalletState; onDone: () => void }) {
  const s = theme.surface;
  const { order, signature } = state;
  const word = order.side.toUpperCase();
  const button = "flex h-12 w-full sm:h-14 flex-none cursor-pointer items-center justify-center rounded-full text-[17px] font-extrabold";
  const navy = { background: s.navyButton, color: theme.text.onDark, boxShadow: `0 5px 0 ${s.navyButtonEdge}` };

  if (state.step === "filled" || state.step === "failed") {
    const good = state.step === "filled";
    const rows: [string, React.ReactNode][] = good
      ? [
          ...(order.outcome ? ([["Outcome", order.outcome]] as [string, string][]) : []),
          ["Side", state.fill ? `${word} at ${formatPrice(state.fill.priceUsd)}` : word],
          ...(state.fill ? ([["Shares", state.fill.shares.toFixed(2)], ["Total, fee included", formatDollars(state.fill.totalUsd)]] as [string, string][]) : []),
        ]
      : [];
    if (signature) rows.push(["Transaction", <TxLink key="tx" signature={signature} />]);
    return (
      <div data-testid="order-result" className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pb-2 sm:gap-5">
        <div className="flex flex-none flex-col items-center gap-2 text-center sm:gap-3.5 sm:pt-8">
          <span className="grid size-16 place-items-center rounded-full sm:size-[92px]" style={good ? { background: s.buyYes, boxShadow: `0 6px 0 ${s.buyYesEdge}` } : { background: s.buyNo, boxShadow: `0 6px 0 ${s.buyNoEdge}` }}>
            <svg className="size-9 sm:size-12" viewBox="0 0 24 24" aria-hidden="true"><path d={good ? CHECK : CROSS} fill={theme.text.onDark} /></svg>
          </span>
          <h2 className="mt-1.5 text-[28px] sm:mt-2 sm:text-4xl" style={{ fontFamily: GABARITO, fontWeight: 800, lineHeight: 1.05, letterSpacing: "-0.01em" }}>
            {good ? (state.partly ? "Partly filled" : "Filled") : state.unsure ? "Not confirmed yet" : "Not filled"}
          </h2>
          <p role="status" className="max-w-[320px] text-[15px] font-medium sm:text-base" style={{ color: theme.text.inkQuiet, textWrap: "pretty" }}>
            {good ? `You bought ${state.fill ? `${state.fill.shares.toFixed(2)} ` : ""}${word} shares in “${order.market}”` : state.message}
          </p>
        </div>
        {(state.returnedUsd ?? 0) >= 0.005 && (
          <p data-testid="order-returned" className="flex-none rounded-2xl px-3.5 py-3 text-sm font-medium" style={{ background: s.info, color: theme.text.info }}>
            {formatDollars(state.returnedUsd!)} was not used and went back to your wallet.
          </p>
        )}
        {rows.length > 0 && (
          <div className="flex-none rounded-[18px] px-4 py-1.5 text-sm font-medium tabular-nums" style={{ background: s.card, border: `2px solid ${s.hairline}` }}>
            {rows.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4 py-1.5 sm:py-2">
                <span style={{ color: theme.text.inkQuiet }}>{label}</span>
                <span className="text-right font-bold">{value}</span>
              </div>
            ))}
          </div>
        )}
        <div className="mt-auto flex flex-none flex-col gap-3 pb-1.5 pt-1">
          {good && wallet.address && (
            <button type="button" data-testid="view-position" onClick={() => wallet.showPosition({ marketId: order.marketId, side: order.side })} className={button} style={{ background: s.softButton }}>View position</button>
          )}
          <button type="button" data-testid="order-done" onClick={() => { control.clear(); onDone(); }} className={button} style={navy}>Done</button>
        </div>
      </div>
    );
  }

  const at = STEPS.indexOf(state.step);
  return (
    <div data-testid="order-progress" className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto pb-2 pt-4 sm:pt-8">
      <div className="flex-none">
        <h2 className="text-[28px]" style={{ fontFamily: GABARITO, fontWeight: 800, lineHeight: 1.1 }}>Buying {word}</h2>
        <p className="mt-1.5 text-base font-medium" style={{ color: theme.text.inkQuiet }}>{formatDollars(order.amountUsd)} on {orderName(order)}</p>
      </div>
      <ol className="flex flex-none flex-col gap-3">
        {STEPS.map((step, i) => (
          <li key={step} aria-current={i === at ? "step" : undefined} className="flex items-center gap-3 text-[17px] font-bold" style={{ opacity: i > at ? 0.4 : 1 }}>
            <span className={`grid size-8 place-items-center rounded-full ${i === at ? "motion-safe:animate-pulse" : ""}`} style={{ background: i < at ? s.buyYes : i === at ? s.navyButton : s.softButton }}>
              {i < at && <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d={CHECK} fill={theme.text.onDark} /></svg>}
            </span>
            {STEP_TEXT[step]}
          </li>
        ))}
      </ol>
      {state.note && <p role="status" data-testid="order-note" className="flex-none rounded-2xl px-3.5 py-3 text-sm font-medium" style={{ background: s.info, color: theme.text.info }}>{state.note}</p>}
      {signature && <p className="flex-none text-sm font-medium" style={{ color: theme.text.inkQuiet }}>Transaction <TxLink signature={signature} /></p>}
      {(state.step === "preparing" || state.step === "approving") && (
        <div className="mt-auto flex-none pt-1">
          <button type="button" data-testid="order-cancel" onClick={control.cancel} className={button} style={{ background: s.softButton }}>Cancel</button>
        </div>
      )}
    </div>
  );
}
