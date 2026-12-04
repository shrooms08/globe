"use client";

// Trading in the side panel (screens D5 Trade, D6 Review, D7 Pending): pick a side and an amount, review what the order
// would cost, then Confirm hands it to useOrder. Its steps show where the button was, and its outcome takes over the panel.
import { useCallback, useEffect, useRef, useState } from "react";
import { theme } from "@/theme";
import { CATEGORY_NAME, formatVolume, toMarkerCategory, type GlobeEvent, type GlobeMarket } from "@/lib/globe-data";
import { BROWSING_ONLY, formatDollars, formatPrice, MAX_ORDER_USD, MIN_ORDER_USD, type OrderPreview, type PreviewRequest, type PreviewResponse, type Side } from "@/lib/trade";
import { BackButton, Line, Lines, Scroll, View } from "@/components/Country/Views";
import type { WalletState } from "@/components/Wallet/useWallet";
import { CATEGORY_ICON } from "@/components/Home/icons";
import Roll from "@/components/Home/Roll";
import { isPlainYes } from "@/lib/outcomes";
import OrderResult from "./OrderResult";
import OrderSteps from "./OrderSteps";
import type { OrderControl } from "./useOrder";

const GABARITO = "var(--font-gabarito), sans-serif";
const QUICK = [5, 10, 25];
const STILL_WORKING_MS = 3_000;
const OFFER_RETRY_MS = 15_000;

type Phase =
  | { at: "form"; message?: string }
  | { at: "loading"; since: number }
  | { at: "review"; preview: OrderPreview; since: number };

const INFO_ICON = "M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20z M11 10h2v7h-2z M11 6.5h2v2h-2z";

export default function TradePanel({
  country, event, market, closed, side: firstSide, wallet, order, canTrade, demo, onBack,
}: {
  country: string;
  event: GlobeEvent;
  market: GlobeMarket;
  closed: boolean;
  side: Side;
  wallet: WalletState;
  order: OrderControl;
  canTrade: boolean;
  /** Made-up numbers to review (the development demo). */
  demo?: OrderPreview;
  onBack: () => void;
}) {
  const [side, setSide] = useState(firstSide);
  const [text, setText] = useState(String(MIN_ORDER_USD));
  const [phase, setPhase] = useState<Phase>({ at: "form" });
  const [now, setNow] = useState(0);
  const request = useRef<AbortController | null>(null);

  const s = theme.surface;
  const cat = toMarkerCategory(event.category);
  const priceOf = (x: Side) => (x === "yes" ? market.yesPriceUsd : market.noPriceUsd);
  const price = priceOf(side);
  const amount = /^\d+(\.\d{0,2})?$/.test(text) ? Number(text) : 0;
  const enough = amount >= MIN_ORDER_USD && amount <= MAX_ORDER_USD;

  // A clock for "still working" and the countdown, only while one of them is on screen.
  const ticking = phase.at !== "form";
  useEffect(() => {
    if (!ticking) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [ticking]);
  const elapsed = phase.at === "form" ? 0 : Math.max(0, now - phase.since);

  const toForm = useCallback((message?: string) => {
    request.current?.abort();
    request.current = null;
    setPhase({ at: "form", message });
  }, []);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => toForm(), [wallet.address, toForm]); // a preview belongs to one wallet

  const review = async () => {
    order.clear();
    if (!wallet.address) return wallet.openPicker();
    if (!price || !enough) return;
    request.current?.abort();
    const mine = (request.current = new AbortController());
    const since = Date.now();
    setNow(since);
    setPhase({ at: "loading", since });
    let result: PreviewResponse;
    try {
      const body: PreviewRequest = { wallet: wallet.address, marketId: market.marketId, side, amountUsd: amount, priceUsd: price };
      const res = await fetch("/api/orders/preview", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: mine.signal,
      });
      if (!res.ok) throw new Error();
      result = await res.json();
    } catch {
      if (request.current === mine) toForm("We couldn't get a preview just now. Try again in a moment.");
      return;
    }
    if (request.current !== mine) return;
    if (!result.ok) return toForm(result.message);
    const at = Date.now();
    setNow(at);
    setPhase({ at: "review", preview: result.preview, since: at });
  };

  const reviewed = useRef(false); // coming back from the review, the form comes in from the left
  const back = () => { order.clear(); toForm(); };

  // This market's order: its progress and outcome take over the panel. One that was never sent
  // ("stopped") leaves the player where they were, with the reason.
  const mine = order.state?.order.marketId === market.marketId ? order.state : null;
  const { setShown } = order;
  const showing = mine !== null;
  useEffect(() => {
    setShown(showing);
    return () => setShown(false);
  }, [showing, setShown]);
  const stopped = mine?.step === "stopped" ? mine.message : undefined;
  const placing = mine && (mine.step === "preparing" || mine.step === "approving" || mine.step === "sending" || mine.step === "waiting") ? mine : null;
  const followed = useRef(false); // its steps were on this panel, so its ending is news
  if (placing) followed.current = true;
  if (mine?.step === "filled" || mine?.step === "failed")
    return (
      <OrderResult
        state={mine} news={followed.current} country={country} wallet={wallet}
        onDone={() => { order.clear(); onBack(); }}
        onRetry={() => { followed.current = false; back(); }}
      />
    );

  const buyLook = (x: Side) => (x === "yes" ? { background: s.buyYes, ["--edge" as string]: s.buyYesEdge } : { background: s.buyNo, ["--edge" as string]: s.buyNoEdge });
  const primary = "press flex h-[58px] w-full flex-none cursor-pointer items-center justify-center rounded-full text-[17px] font-extrabold disabled:cursor-not-allowed disabled:opacity-50";
  const quiet = { color: theme.text.inkQuiet };
  const bad = { background: theme.text.noPill, color: theme.text.no };

  if (phase.at === "review" || placing) {
    reviewed.current = true;
    const p = phase.at === "review" ? phase.preview : demo; // none when the order was followed after a reload
    const buying = placing?.order.side ?? p!.side;
    const word = buying.toUpperCase();
    const outcome = placing ? placing.order.outcome : isPlainYes(p!.outcome) ? "" : p!.outcome;
    const left = p ? Math.ceil(p.expiresInSeconds - elapsed / 1000) : 0;
    const expired = !placing && left <= 0;
    return (
      <View key="review" from="right" testId="trade-review" onEscape={placing ? undefined : () => toForm()}>
        <div data-grip="" className="flex h-10 flex-none items-center justify-between gap-3 max-sm:touch-none">
          {placing ? <span className="text-[15px] font-bold" style={quiet}>Placing your order</span> : <BackButton testId="trade-back" onClick={back}>Edit</BackButton>}
          <span className="text-[13px] font-semibold" style={quiet}>One signature</span>
        </div>
        <Scroll>
          <h2 className="flex-none text-[28px] sm:text-[32px]" style={{ fontFamily: GABARITO, fontWeight: 800, lineHeight: 1.05, letterSpacing: "-0.01em" }}>Review your trade</h2>
          <div className="flex flex-none flex-col gap-3.5 rounded-[20px] p-[18px]" style={{ background: s.card, border: `2px solid ${s.hairline}` }}>
            <span data-testid="trade-title" className="text-base font-bold" style={{ lineHeight: 1.3, textWrap: "pretty" }}>{event.title}</span>
            {outcome && <span data-testid="trade-outcome" className="-mt-2 text-[15px] font-semibold">{outcome}</span>}
            <div className="flex items-center gap-3">
              <span className="flex-none rounded-xl px-3.5" style={{ background: buying === "yes" ? theme.text.yesPill : theme.text.noPill, color: buying === "yes" ? theme.text.yes : s.buyNoOutline, font: `800 16px/36px ${GABARITO}` }}>Buy {word}</span>
              <span className="text-[15px] font-semibold tabular-nums">{p ? `about ${p.shares.toFixed(2)} shares` : formatDollars(placing!.order.amountUsd)}</span>
            </div>
          </div>
          {p && (
            <>
              <Lines dim={expired}>
                <Line label="Fee, included" value={formatDollars(p.feeUsd)} />
                <Line label="Network cost" value={`up to ${p.networkCostSol} SOL`} />
                <Line label="Highest price you accept" value={formatPrice(p.maxPriceUsd)} />
                <Line label="You pay" value={`${formatDollars(p.totalUsd)} in ${p.token}`} strong rule />
                <Line label={`Pays out if ${word}`} value={formatDollars(p.payoutUsd)} strong colour={theme.text.yes} />
              </Lines>
              {!placing && <p data-testid="sol-cost" className="flex-none text-[13px] font-medium" style={{ ...quiet, lineHeight: 1.45, textWrap: "pretty" }}>
                If the price rises above {formatPrice(p.maxPriceUsd)} before your order fills, the unfilled part comes straight back to your wallet. Over half of the network cost comes back when the order closes.
              </p>}
            </>
          )}
          {stopped && <p role="status" data-testid="order-stopped" className="flex-none rounded-2xl px-3.5 py-3 text-sm font-bold" style={bad}>{stopped}</p>}
        </Scroll>
        {placing ? <OrderSteps state={placing} shares={p?.shares} onCancel={order.cancel} /> : (
          <div className="flex flex-none flex-col gap-2.5 pb-1.5">
            {expired ? (
              <button type="button" data-testid="trade-refresh" onClick={review} className={primary} style={{ ...buyLook(buying), ["--edge-h" as string]: "6px", color: theme.text.onDark }}>Refresh preview</button>
            ) : (
              <button
                type="button"
                data-testid="trade-confirm"
                disabled={!wallet.address || order.running}
                onClick={() => wallet.address && order.confirm({ wallet: wallet.address, marketId: market.marketId, side: p!.side, amountUsd: p!.totalUsd, market: p!.market, outcome: isPlainYes(p!.outcome) ? "" : p!.outcome })}
                className={primary}
                style={{ ...buyLook(buying), ["--edge-h" as string]: "6px", color: theme.text.onDark }}
              >
                Confirm · {formatDollars(p!.totalUsd)}
              </button>
            )}
            <span className="pt-1 text-center text-xs font-medium" style={quiet}>{order.running ? "Your other order is still going through." : "Your wallet will ask you to approve the trade."}</span>
            <span role="status" data-testid="trade-expiry" className="-mt-1.5 text-center text-xs font-medium tabular-nums" style={quiet}>
              {expired ? "This preview has expired. Prices may have changed." : `These numbers hold for ${left} more second${left === 1 ? "" : "s"}.`}
            </span>
          </div>
        )}
      </View>
    );
  }

  const loading = phase.at === "loading";
  const slow = loading && elapsed >= OFFER_RETRY_MS;
  const message = closed
    ? "This market has closed, so it can't be traded any more."
    : phase.at === "form" ? phase.message ?? stopped
    : slow ? "This is taking longer than usual." : elapsed >= STILL_WORKING_MS ? "Still working…" : undefined;
  const label = slow ? "Try again" : loading ? "Getting your preview…" : wallet.address ? "Review trade" : "Connect wallet to continue";
  const pale = `color-mix(in srgb, ${theme.category[cat]} 28%, ${s.card})`;

  return (
    <View key="form" from={reviewed.current ? "left" : "right"} testId="trade-panel" onEscape={onBack}>
      <div data-grip="" className="flex flex-none items-center justify-between gap-3 max-sm:touch-none">
        <BackButton testId="trade-back" onClick={onBack}>{country}</BackButton>
        <span className="flex h-8 flex-none items-center gap-1.5 rounded-full pl-2 pr-3 text-[13px] font-bold" style={{ background: pale }}>
          <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d={CATEGORY_ICON[cat]} fill={theme.text.ink} fillRule="evenodd" /></svg>
          {CATEGORY_NAME[cat]}
        </span>
      </div>
      <Scroll>
        <div className="flex-none">
          <h2 data-testid="trade-title" className="text-2xl sm:text-[28px]" style={{ fontFamily: GABARITO, fontWeight: 800, lineHeight: 1.1, letterSpacing: "-0.01em", textWrap: "balance" }}>{event.title}</h2>
          {!isPlainYes(market.title) && <div data-testid="trade-outcome" className="mt-1.5 text-base font-bold">{market.title}</div>}
          <div className="mt-1.5 text-sm font-medium" style={quiet}>{formatVolume(event.volume24hUsd)} traded in 24h</div>
        </div>
        <div className="flex flex-none flex-col gap-2.5">
          <div className="grid grid-cols-2 gap-3 pb-[5px]">
            {(["yes", "no"] as const).map((x) => {
              const on = side === x;
              const fg = on ? theme.text.onDark : x === "yes" ? theme.text.yes : s.buyNoOutline;
              return (
                <button
                  key={x}
                  type="button"
                  data-testid={`side-${x}`}
                  aria-pressed={on}
                  disabled={loading}
                  onClick={() => { setSide(x); toForm(); }}
                  className="press flex h-[72px] cursor-pointer flex-col items-center justify-center gap-1 rounded-[20px] border-2"
                  style={{
                    ...(on ? buyLook(x) : { background: s.card, ["--edge" as string]: s.rowShadow }), ["--edge-h" as string]: "5px",
                    borderColor: on ? (x === "yes" ? s.buyYes : s.buyNo) : x === "yes" ? s.yesBorder : s.noBorder, color: fg,
                  }}
                >
                  <span className="text-[15px] font-bold">Buy {x.toUpperCase()}</span>
                  <span style={{ font: `800 26px/1 ${GABARITO}` }}>{priceOf(x) ? <Roll text={formatPrice(priceOf(x)!)} color={fg} /> : "–"}</span>
                </button>
              );
            })}
          </div>
          {price ? (
            <p data-testid="price-explained" className="text-[13px] font-medium" style={{ ...quiet, lineHeight: 1.45, textWrap: "pretty" }}>
              {formatPrice(price)} means the market sees a {formatPrice(price).replace("¢", "%")} chance{side === "no" && " of NO"}. Each share pays $1 if you are right.
            </p>
          ) : null}
        </div>
        <div className="flex flex-none flex-col gap-2">
          <div className="flex items-baseline justify-between">
            <label htmlFor="trade-amount" className="text-[15px] font-bold">Amount</label>
            <span className="text-[13px] font-medium" style={{ color: enough ? theme.text.inkQuiet : theme.text.no }}>{amount > MAX_ORDER_USD ? `Maximum $${MAX_ORDER_USD}` : `Minimum $${MIN_ORDER_USD}`}</span>
          </div>
          <div className="flex h-[62px] items-center rounded-[18px] px-[18px]" style={{ background: s.card, border: `2.5px solid ${theme.text.ink}`, font: `800 34px/1 ${GABARITO}` }}>
            <span>$</span>
            <input
              id="trade-amount"
              data-testid="trade-amount"
              inputMode="decimal"
              autoComplete="off"
              value={text}
              disabled={loading}
              onChange={(e) => { const v = e.target.value.replace(",", "."); if (/^\d{0,6}(\.\d{0,2})?$/.test(v)) { setText(v); toForm(); } }}
              className="w-0 min-w-0 flex-1 bg-transparent outline-none"
            />
            {price && enough ? <span className="text-sm font-semibold tabular-nums" style={{ fontFamily: "var(--font-figtree), sans-serif", ...quiet }}>about {(amount / price).toFixed(2)} shares</span> : null}
          </div>
          <div className="grid grid-cols-3 gap-2">
            {QUICK.map((q) => (
              <button key={q} type="button" data-testid={`quick-${q}`} disabled={loading} onClick={() => { setText(String(q)); toForm(); }} className="preset h-11 cursor-pointer rounded-full text-[15px] font-bold" style={amount === q ? { background: s.navyButton, color: theme.text.onDark } : { background: s.softButton, color: theme.text.ink }}>${q}</button>
            ))}
          </div>
        </div>
        {price && enough ? (
          <Lines>
            <Line label="Price per share" value={formatPrice(price)} />
            <Line label="You pay, fee included" value={formatDollars(amount)} />
            <Line label={`Pays out if ${side.toUpperCase()}`} value={`up to ${formatDollars(amount / price)}`} strong rule colour={theme.text.yes} />
          </Lines>
        ) : null}
        {(message || canTrade) && <p role={message ? "status" : undefined} data-testid={message ? "trade-message" : undefined} className="flex flex-none items-start gap-2.5 rounded-2xl px-3.5 py-3 text-[13px] font-medium" style={{ background: s.info, color: theme.text.info, lineHeight: 1.4 }}>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" className="mt-px flex-none"><path d={INFO_ICON} fill={theme.text.info} fillRule="evenodd" /></svg>
          <span>{message ?? "This trade needs a little SOL for Solana network costs. Keep about 0.01 SOL in your wallet."}</span>
        </p>}
      </Scroll>
      <div className="flex-none pb-1.5">
        {canTrade ? (
          <button type="button" data-testid="trade-submit" onClick={review} disabled={closed || (loading && !slow) || (wallet.address !== null && (!enough || !price))} className={primary} style={{ ...buyLook(side), ["--edge-h" as string]: "6px", color: theme.text.onDark }}>{label}</button>
        ) : (
          <div data-testid="browsing-only" className="flex flex-col items-center gap-1.5 rounded-[20px] px-4 py-3.5 text-center" style={{ background: s.softButton }}>
            <span className="text-base font-extrabold">Browsing only</span>
            <span className="text-[13px] font-medium" style={{ ...quiet, lineHeight: 1.4, textWrap: "pretty" }}>{BROWSING_ONLY}</span>
          </div>
        )}
      </div>
    </View>
  );
}
