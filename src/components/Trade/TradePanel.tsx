"use client";

// Trade panel (screen "03 Trade"), inside the country panel: pick a side and an amount, review what the order would
// cost, then Confirm hands it to useOrder.
import { useCallback, useEffect, useRef, useState } from "react";
import { theme } from "@/theme";
import { CATEGORY_NAME, formatVolume, toMarkerCategory, type GlobeEvent, type GlobeMarket } from "@/lib/globe-data";
import { formatDollars, formatPrice, MAX_ORDER_USD, MIN_ORDER_USD, type OrderPreview, type PreviewRequest, type PreviewResponse, type Side } from "@/lib/trade";
import type { WalletState } from "@/components/Wallet/useWallet";
import { CATEGORY_ICON } from "@/components/Home/icons";
import { isPlainYes } from "@/lib/outcomes";
import OrderView from "./OrderView";
import type { OrderControl } from "./useOrder";

const GABARITO = "var(--font-gabarito), sans-serif";
const QUICK = [5, 10, 25];
const STILL_WORKING_MS = 3_000;
const OFFER_RETRY_MS = 15_000;

type Phase =
  | { at: "form"; message?: string }
  | { at: "loading"; since: number }
  | { at: "review"; preview: OrderPreview; since: number };

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-4 py-1.5">
      <span style={{ color: theme.text.inkQuiet }}>{label}</span>
      <span className={strong ? "font-extrabold" : "font-bold"}>{value}</span>
    </div>
  );
}

export default function TradePanel({
  country, event, market, closed, side: firstSide, wallet, order, canTrade, onBack,
}: {
  country: string;
  event: GlobeEvent;
  market: GlobeMarket;
  closed: boolean;
  side: Side;
  wallet: WalletState;
  order: OrderControl;
  canTrade: boolean;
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

  const primary = "flex h-[58px] w-full flex-none cursor-pointer items-center justify-center rounded-full text-[17px] font-extrabold disabled:cursor-not-allowed disabled:opacity-50";
  const buy = { background: s.buyYes, color: theme.text.onDark, boxShadow: `0 6px 0 ${s.buyYesEdge}` };
  const info = { background: s.info, color: theme.text.info };

  const back = phase.at === "review" ? () => { order.clear(); toForm(); } : onBack;
  const header = (
    <div className="flex flex-none items-center justify-between">
      <button type="button" data-testid="trade-back" onClick={back} className="flex h-11 cursor-pointer items-center gap-1 rounded-full pl-2 pr-4 text-[15px] font-bold" style={{ background: s.softButton }}>
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 6l-6 6 6 6 1.5-1.5-4.5-4.5 4.5-4.5z" fill={theme.text.ink} /></svg>
        {phase.at === "review" ? "Change order" : country}
      </button>
      <span className="flex h-8 items-center gap-1.5 rounded-full pl-2 pr-3 text-[13px] font-bold" style={{ background: `color-mix(in srgb, ${theme.category[cat]} 28%, ${s.card})` }}>
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d={CATEGORY_ICON[cat]} fill={theme.text.ink} fillRule="evenodd" /></svg>
        {CATEGORY_NAME[cat]}
      </span>
    </div>
  );
  const title = (
    <div className="flex-none">
      <h2 data-testid="trade-title" className="text-2xl sm:text-[28px]" style={{ fontFamily: GABARITO, fontWeight: 800, lineHeight: 1.1, letterSpacing: "-0.01em", textWrap: "balance" }}>{event.title}</h2>
      {!isPlainYes(market.title) && <div data-testid="trade-outcome" className="mt-1.5 text-base font-bold">{market.title}</div>}
      <div className="mt-1.5 text-sm font-medium" style={{ color: theme.text.inkQuiet }}>{formatVolume(event.volume24hUsd)} traded in 24h</div>
    </div>
  );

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
  if (mine && mine.step !== "stopped") return <OrderView state={mine} control={order} wallet={wallet} onDone={onBack} />;

  if (phase.at === "review") {
    const p = phase.preview;
    const left = Math.ceil(p.expiresInSeconds - elapsed / 1000);
    const word = p.side.toUpperCase();
    return (
      <div data-testid="trade-review" className="flex min-h-0 flex-1 flex-col gap-3 sm:gap-4 overflow-y-auto pb-2" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); toForm(); } }}>
        {header}
        {title}
        <div className="flex-none rounded-[18px] px-4 py-1.5 text-sm font-medium tabular-nums" style={{ background: s.card, border: `2px solid ${s.hairline}`, opacity: left > 0 ? 1 : 0.5 }}>
          <Line label="You're buying" value={`about ${p.shares.toFixed(2)} ${word} shares`} />
          <Line label="Highest price per share" value={formatPrice(p.maxPriceUsd)} />
          <Line label="Fee, included" value={formatDollars(p.feeUsd)} />
          <Line label="You pay" value={`${formatDollars(p.totalUsd)} in ${p.token}`} strong />
          <p data-testid="sol-cost" className="py-1.5" style={{ color: theme.text.inkQuiet }}>Uses up to {p.networkCostSol} SOL; over half comes back when the order closes.</p>
          <div className="mt-1 flex justify-between gap-4 py-2" style={{ borderTop: `1.5px solid ${s.hairline}` }}>
            <span className="font-bold">Pays out if {word}</span>
            <span className="font-extrabold" style={{ color: theme.text.yes }}>{formatDollars(p.payoutUsd)}</span>
          </div>
        </div>
        <p role="status" data-testid="trade-expiry" className="flex-none rounded-2xl px-3.5 py-3 text-[13px] font-medium" style={info}>
          {left > 0 ? `These numbers hold for ${left} more second${left === 1 ? "" : "s"}.` : "This preview has expired. Prices may have changed."}
        </p>
        {stopped && <p role="status" data-testid="order-stopped" className="flex-none rounded-2xl px-3.5 py-3 text-sm font-bold" style={{ background: theme.text.noPill, color: theme.text.no }}>{stopped}</p>}
        <div className="mt-auto flex flex-none flex-col gap-2.5 pt-1">
          {left > 0 ? (
            <button
              type="button"
              data-testid="trade-confirm"
              disabled={!wallet.address || order.running}
              onClick={() => wallet.address && order.confirm({ wallet: wallet.address, marketId: market.marketId, side: p.side, amountUsd: p.totalUsd, market: p.market, outcome: isPlainYes(p.outcome) ? "" : p.outcome })}
              className={primary}
              style={buy}
            >
              Confirm · Buy {word} for {formatDollars(p.totalUsd)}
            </button>
          ) : (
            <button type="button" data-testid="trade-refresh" onClick={review} className={primary} style={buy}>Refresh preview</button>
          )}
          <span className="text-center text-xs font-medium" style={{ color: theme.text.inkQuiet }}>{order.running ? "Your other order is still going through." : "Your wallet will ask you to approve the trade."}</span>
        </div>
      </div>
    );
  }

  const loading = phase.at === "loading";
  const slow = loading && elapsed >= OFFER_RETRY_MS;
  const message = closed
    ? "This market has closed, so it can't be traded any more."
    : !canTrade ? "Orders aren't available from your location, but everything else works."
    : phase.at === "form" ? phase.message ?? stopped
    : slow ? "This is taking longer than usual." : elapsed >= STILL_WORKING_MS ? "Still working…" : undefined;
  const label = slow ? "Try again" : loading ? "Getting your preview…" : wallet.address ? "Review order" : "Connect wallet to continue";

  return (
    <div data-testid="trade-panel" className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pb-2" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onBack(); } }}>
      {header}
      {title}
      <div className="grid flex-none grid-cols-2 gap-3 pb-[5px]">
        {(["yes", "no"] as const).map((x) => {
          const on = side === x;
          const solid = x === "yes" ? { background: s.buyYes, boxShadow: `0 5px 0 ${s.buyYesEdge}` } : { background: s.buyNo, boxShadow: `0 5px 0 ${s.buyNoEdge}` };
          return (
            <button
              key={x}
              type="button"
              data-testid={`side-${x}`}
              aria-pressed={on}
              disabled={loading}
              onClick={() => { setSide(x); toForm(); }}
              className="flex h-[72px] cursor-pointer flex-col items-center justify-center gap-1 rounded-[20px]"
              style={on ? { ...solid, color: theme.text.onDark } : { background: s.card, border: `2px solid ${x === "yes" ? s.hairline : s.noBorder}`, color: x === "yes" ? theme.text.yes : s.buyNoOutline, boxShadow: `0 5px 0 ${s.rowShadow}` }}
            >
              <span className="text-[15px] font-bold">Buy {x.toUpperCase()}</span>
              <span style={{ font: `800 26px/1 ${GABARITO}` }}>{priceOf(x) ? formatPrice(priceOf(x)!) : "–"}</span>
            </button>
          );
        })}
      </div>
      <div className="flex flex-none flex-col gap-2">
        <div className="flex items-baseline justify-between">
          <label htmlFor="trade-amount" className="text-[15px] font-bold">Amount</label>
          <span className="text-[13px] font-medium" style={{ color: enough ? theme.text.inkQuiet : theme.text.no }}>{amount > MAX_ORDER_USD ? `Maximum $${MAX_ORDER_USD}` : `Minimum $${MIN_ORDER_USD}`}</span>
        </div>
        <div className="flex h-16 items-center rounded-[18px] px-[18px]" style={{ background: s.card, border: `2.5px solid ${theme.text.ink}`, font: `800 34px/1 ${GABARITO}` }}>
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
          {price && enough ? <span className="text-sm font-semibold tabular-nums" style={{ fontFamily: "var(--font-figtree), sans-serif", color: theme.text.inkQuiet }}>about {(amount / price).toFixed(2)} shares</span> : null}
        </div>
        <div className="grid grid-cols-3 gap-2">
          {QUICK.map((q) => (
            <button key={q} type="button" data-testid={`quick-${q}`} disabled={loading} onClick={() => { setText(String(q)); toForm(); }} className="h-11 cursor-pointer rounded-full text-[15px] font-bold" style={amount === q ? { background: s.navyButton, color: theme.text.onDark } : { background: s.softButton }}>${q}</button>
          ))}
        </div>
      </div>
      {message && <p role="status" data-testid="trade-message" className="flex-none rounded-2xl px-3.5 py-3 text-sm font-medium" style={info}>{message}</p>}
      <div className="mt-auto flex-none pt-1">
        <button type="button" data-testid="trade-submit" onClick={review} disabled={closed || !canTrade || (loading && !slow) || (wallet.address !== null && (!enough || !price))} className={primary} style={buy}>{label}</button>
      </div>
    </div>
  );
}
