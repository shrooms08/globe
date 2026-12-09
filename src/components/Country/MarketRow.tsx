"use client";

// One market row (screen 02): category icon tile, event title, "$X · 24h", YES price pill in cents.
// The outcome that leads, or has nearly settled it, is named, and the pill is its YES price.
// Clicking expands the row to its outcomes, each with Buy YES and Buy NO: 5 at first, then all of them.
import { memo, useEffect, useRef, useState } from "react";
import { theme } from "@/theme";
import { formatCents, formatVolume, toMarkerCategory, type GlobeEvent, type GlobeMarket } from "@/lib/globe-data";
import { inPlay, inPlayFirst, leader, naturalOrder } from "@/lib/outcomes";
import type { Side } from "@/lib/trade";
import { CATEGORY_ICON } from "@/components/Home/icons";
import { HoldTag, useHeld } from "@/components/Wallet/Holdings";
import { leagueName } from "@/lib/leagues";
import Roll from "@/components/Home/Roll";

const GABARITO = "var(--font-gabarito), sans-serif";
const FIGTREE = "var(--font-figtree), sans-serif";
const FIRST_OUTCOMES = 5;

/** Counts price changes. Used as a key, a new count restarts the highlight animation. */
function useChanges(price: string) {
  const last = useRef(price);
  const [changes, setChanges] = useState(0);
  useEffect(() => {
    if (last.current === price) return;
    last.current = price;
    setChanges((n) => n + 1);
  }, [price]);
  return changes;
}

function BuyButton({ side, price, onClick }: { side: Side; price: number | null; onClick: () => void }) {
  const text = formatCents(price);
  const changes = useChanges(text);
  const s = theme.surface;
  const look = side === "yes"
    ? { background: s.buyYes, color: theme.text.onDark, borderColor: s.buyYes }
    : { background: s.card, color: s.buyNoOutline, borderColor: s.noBorder };
  return (
    <button
      type="button"
      data-testid={`buy-${side}`}
      onClick={onClick}
      disabled={!price}
      className="h-11 cursor-pointer rounded-full border-2 text-sm font-bold tabular-nums disabled:opacity-50"
      style={{ ...look, fontFamily: FIGTREE }}
    >
      <span key={changes} className={`rounded-full px-1.5 py-0.5 ${changes ? "price-changed" : ""}`} style={{ ["--flash" as string]: look.color }}>
        Buy {side.toUpperCase()} {text}
      </span>
    </button>
  );
}

/** The YES price. When it changes, its digits roll, the pill flashes and a badge says by how many cents. */
function Pill({ usd }: { usd: number }) {
  const fg = theme.text.yes;
  const cents = Math.round(usd * 100);
  const last = useRef(cents);
  const [change, setChange] = useState({ n: 0, by: 0 });
  useEffect(() => {
    const by = cents - last.current;
    last.current = cents;
    if (by) setChange((c) => ({ n: c.n + 1, by }));
  }, [cents]);
  const up = change.by > 0;
  return (
    <div
      data-testid="yes-pill"
      className="relative flex flex-col items-center"
      style={{ gap: 3, minWidth: 58, padding: 8, borderRadius: 14, background: theme.text.yesPill }}
    >
      {change.n > 0 && <span key={change.n} aria-hidden="true" className="pill-changed absolute inset-0 rounded-[14px]" style={{ ["--flash" as string]: up ? theme.text.priceUp : theme.text.priceDown }} />}
      <span className="relative" style={{ font: `700 11px ${FIGTREE}`, color: fg, letterSpacing: "0.05em" }}>YES</span>
      <span className="relative" style={{ font: `800 20px/1 ${GABARITO}` }}><Roll text={formatCents(usd)} color={fg} /></span>
      {change.n > 0 && (
        <span
          key={-change.n}
          aria-hidden="true"
          data-testid="price-change"
          className="change pointer-events-none absolute -right-1.5 -top-2.5 h-5 rounded-full px-1.5"
          style={{ background: up ? theme.surface.buyYes : theme.surface.buyNo, color: theme.text.onDark, font: `800 11px/20px ${GABARITO}` }}
        >
          {up ? "+" : "-"}{Math.abs(change.by)}
        </span>
      )}
    </div>
  );
}

/** The wallet's positions in this event, or in one outcome of it. */
function Held({ eventId, marketId }: { eventId: string; marketId?: string }) {
  const { held, openAt } = useHeld(eventId, marketId);
  return <HoldTag held={held} onOpen={openAt} />;
}

function HeldRow({ eventId }: { eventId: string }) {
  const { held, openAt } = useHeld(eventId);
  return held.length ? <div className="flex" style={{ padding: "0 12px 12px 68px", marginTop: -4 }}><HoldTag held={held} onOpen={openAt} /></div> : null;
}

function Outcomes({ event, spotlight, onBuy }: { event: GlobeEvent; spotlight: string | null; onBuy: (market: GlobeMarket, side: Side) => void }) {
  const [all, setAll] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const s = theme.surface;
  const several = event.openMarkets > 1;
  const list = inPlayFirst(naturalOrder(event.markets, Date.parse(event.fetchedAt)));
  // Show the outcome tapped in "What moved", wherever it is in the list.
  const spot = useRef<HTMLDivElement>(null);
  const place = spotlight ? list.findIndex((m) => m.marketId === spotlight) : -1;
  const below = place >= FIRST_OUTCOMES;
  useEffect(() => { if (below) setAll(true); }, [below]);
  useEffect(() => {
    const el = spot.current;
    let scroller = el?.parentElement; // the list on desktop, the whole sheet on phones
    while (scroller && !/auto|scroll/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
    if (el && scroller) scroller.scrollTop += el.getBoundingClientRect().top - scroller.getBoundingClientRect().top - scroller.clientHeight / 3;
  }, [place, all]);
  const toggle = () => {
    setAll(!all);
    // A long list just collapsed above the reader: bring the row back into view.
    if (all) requestAnimationFrame(() => box.current?.parentElement?.scrollIntoView({ block: "nearest" }));
  };
  return (
    <div ref={box} data-testid="outcomes" className="flex flex-col" style={{ gap: 8, padding: "0 12px 12px 14px" }}>
      {(all ? list : list.slice(0, FIRST_OUTCOMES)).map((m) => (
        <div key={m.marketId} ref={m.marketId === spotlight ? spot : undefined} data-testid="outcome" className={`flex flex-col ${m.marketId === spotlight ? "spotlight" : ""}`} style={{ ["--spot" as string]: s.info, gap: 8, borderTop: `1.5px solid ${s.hairline}`, paddingTop: 8, opacity: several && !inPlay(m) ? 0.6 : 1 }}>
          <span style={{ font: `600 13px/1.3 ${FIGTREE}`, color: theme.text.ink }}>{m.title}</span>
          <Held eventId={event.eventId} marketId={m.marketId} />
          {m.unclear ? (
            <span data-testid="unclear" style={{ font: `500 13px ${FIGTREE}`, color: theme.text.inkQuiet }}>Not available here yet</span>
          ) : (
            <div className="grid grid-cols-2" style={{ gap: 8 }}>
              <BuyButton side="yes" price={m.yesPriceUsd} onClick={() => onBuy(m, "yes")} />
              <BuyButton side="no" price={m.noPriceUsd} onClick={() => onBuy(m, "no")} />
            </div>
          )}
        </div>
      ))}
      {event.openMarkets > FIRST_OUTCOMES && (
        <button type="button" data-testid="toggle-outcomes" aria-expanded={all} onClick={toggle} className="h-11 flex-none cursor-pointer rounded-full text-sm font-bold" style={{ background: s.softButton, color: theme.text.ink, fontFamily: FIGTREE }}>
          {all ? "Show fewer" : `Show all ${event.openMarkets} outcomes`}
        </button>
      )}
    </div>
  );
}

export default memo(function MarketRow({ event, place, expanded, spotlight, onToggle, onBuy, showLeague = true }: {
  event: GlobeEvent;
  /** In the list, for coming in one after the other. */
  place: number;
  expanded: boolean; spotlight: string | null; onToggle: (event: GlobeEvent) => void; onBuy: (event: GlobeEvent, market: GlobeMarket, side: Side) => void;
  /** False when the list is already narrowed to one league: the label would say nothing new. */
  showLeague?: boolean;
}) {
  const cat = toMarkerCategory(event.category);
  const lead = leader(event);
  const several = event.openMarkets > 1;
  const s = theme.surface;
  return (
    <div
      data-testid="market-row"
      data-calm="none"
      className="row enter"
      style={{
        ["--line" as string]: s.hairline, ["--line-hover" as string]: s.hairlineHover, ["--edge" as string]: s.rowShadow, ["--rise" as string]: "8px",
        ["--enter-ms" as string]: "320ms", ["--wait" as string]: `calc(var(--in, 0ms) + ${120 + place * 40}ms)`, background: s.card, borderRadius: 18,
      }}
    >
      <button
        type="button"
        onClick={() => onToggle(event)}
        aria-expanded={expanded}
        className="grid w-full cursor-pointer items-center text-left"
        style={{ gridTemplateColumns: "40px minmax(0,1fr) auto", gap: 14, padding: "12px 12px 12px 14px", color: theme.text.ink }}
      >
        <div className="grid place-items-center" style={{ width: 40, height: 40, borderRadius: 12, background: theme.category[cat] }}>
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
            <path d={CATEGORY_ICON[cat]} fill={theme.text.ink} fillRule="evenodd" />
          </svg>
        </div>
        <div className="flex min-w-0 flex-col" style={{ gap: 3 }}>
          <span style={{ font: `700 15px/1.25 ${FIGTREE}`, textWrap: "pretty" }}>{event.title}</span>
          {lead?.label && (
            <span data-testid="leading-outcome" className="truncate" style={{ font: `600 13px ${FIGTREE}`, color: theme.text.ink }}>
              {lead.label}
            </span>
          )}
          {/* The league, when it has a name, leads this line; the line never wraps, so the row keeps its height. */}
          <span className="truncate" style={{ font: `500 13px ${FIGTREE}`, color: theme.text.inkQuiet, fontVariantNumeric: "tabular-nums" }}>
            {showLeague && leagueName(event.league) && <span data-testid="row-league" style={{ fontWeight: 700 }}>{leagueName(event.league)} · </span>}
            {formatVolume(event.volume24hUsd)} · 24h{several ? ` · ${event.openMarkets} outcomes` : ""}
          </span>
        </div>
        {lead ? <Pill key={lead.market.marketId} usd={lead.market.yesPriceUsd} /> : <span style={{ font: `600 13px ${FIGTREE}`, color: theme.text.inkQuiet }}>Closed</span>}
      </button>
      <HeldRow eventId={event.eventId} />
      {expanded && <Outcomes event={event} spotlight={spotlight} onBuy={(market, side) => onBuy(event, market, side)} />}
    </div>
  );
});
