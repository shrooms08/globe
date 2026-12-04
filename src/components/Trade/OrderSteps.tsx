"use client";

// An order under way (screen D7), where the Confirm button was: four steps, the one it is at, and what the player can do.
import { theme } from "@/theme";
import TxLink from "./TxLink";
import { STEP_TEXT, type OrderState } from "./useOrder";

const STEPS = Object.keys(STEP_TEXT) as (keyof typeof STEP_TEXT)[];
const CHECK = "M9.5 15.6L5.4 11.5 3.6 13.3 9.5 19.2 20.4 8.3 18.6 6.5z";
const WALLET = "M3 7a3 3 0 0 1 3-3h11v3H6a1 1 0 0 0 0 2h15v11H6a3 3 0 0 1-3-3z M16.5 13a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3z";

export default function OrderSteps({ state, shares, onCancel }: { state: Extract<OrderState, { step: "preparing" | "approving" | "sending" | "waiting" }>; shares?: number; onCancel: () => void }) {
  const s = theme.surface;
  const at = STEPS.indexOf(state.step);
  const hint = {
    preparing: shares ? `Pricing about ${shares.toFixed(2)} shares` : "Getting the latest price",
    approving: "Check the wallet window that just opened",
    sending: "Usually takes a second or two",
    waiting: "Matching your order with sellers",
  };
  return (
    <div className="flex flex-none flex-col gap-2.5 pb-1.5">
      <div data-testid="order-progress" className="appear flex flex-col gap-3 rounded-[22px] p-4" style={{ background: s.navyButton, color: theme.text.onDark }}>
        <div aria-hidden="true" className="grid grid-cols-4 gap-1.5">
          {STEPS.map((step, i) => (
            <span key={step} className="relative h-1.5 overflow-hidden rounded-full" style={{ background: s.chipBorder }}>
              <span className="bar absolute inset-0 rounded-full" style={{ background: s.live, transform: `scaleX(${i < at ? 1 : 0})` }} />
              {i === at && <span className="bar-active absolute inset-y-0 w-2/5 rounded-full" style={{ background: s.progress }} />}
            </span>
          ))}
        </div>
        <ol className="flex flex-col gap-2.5">
          {STEPS.map((step, i) => (
            <li key={step} aria-current={i === at ? "step" : undefined} className="flex items-center gap-3 transition-opacity duration-200" style={{ opacity: i > at ? 0.5 : 1 }}>
              <span className="grid size-[26px] flex-none place-items-center">
                {i < at ? (
                  <span className="pop grid size-6 place-items-center rounded-full" style={{ ["--pop-ms" as string]: "240ms", background: s.live }}>
                    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d={CHECK} fill={theme.text.ink} /></svg>
                  </span>
                ) : i > at ? <span className="size-2.5 rounded-full" style={{ background: s.counterSeparator }} />
                : step === "approving" ? (
                  <svg className="nudge" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d={WALLET} fill={theme.text.onDark} fillRule="evenodd" /></svg>
                ) : <span className="spinner size-5 rounded-full border-[3px]" style={{ borderColor: s.chipBorder, borderTopColor: theme.text.onDark }} />}
              </span>
              <span className="flex min-w-0 flex-col gap-px">
                <span className="text-[15px] font-bold">{STEP_TEXT[step]}</span>
                {i === at && <span className="text-[13px] font-medium" style={{ color: theme.text.onDarkQuiet }}>{hint[step]}</span>}
              </span>
            </li>
          ))}
        </ol>
        {state.note && <p role="status" data-testid="order-note" className="text-[13px] font-medium" style={{ color: theme.text.hint, lineHeight: 1.4 }}>{state.note}</p>}
        {state.signature && <p className="text-[13px] font-medium" style={{ color: theme.text.onDarkQuiet }}>Transaction <TxLink signature={state.signature} colour={theme.text.onDark} /></p>}
      </div>
      {(state.step === "preparing" || state.step === "approving") && (
        <button type="button" data-testid="order-cancel" onClick={onCancel} className="squish h-12 w-full cursor-pointer rounded-full text-[15px] font-bold" style={{ background: s.softButton }}>Cancel</button>
      )}
    </div>
  );
}
