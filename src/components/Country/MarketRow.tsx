"use client";

// One market row (screen 02): category icon tile, event title, "$X · 24h", YES price pill in cents.
// Several open markets: the leading in-play outcome's name is shown and the pill is its YES price.
// Clicking expands the row to its outcomes, each with Buy YES and Buy NO: 5 at first, then all of them.
import { useEffect, useRef, useState } from "react";
import { theme } from "@/theme";
import { formatCents, formatVolume, toMarkerCategory, type GlobeEvent, type GlobeMarket } from "@/lib/globe-data";
import { inPlay, inPlayFirst, naturalOrder } from "@/lib/outcomes";
import type { Side } from "@/lib/trade";
import { CATEGORY_ICON } from "@/components/Home/icons";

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

function Pill({ price }: { price: string }) {
  const bg = theme.text.yesPill;
  const fg = theme.text.yes;
  const changes = useChanges(price);
  return (
    <div
      key={changes}
      className={`flex flex-col items-center ${changes ? "price-changed" : ""}`}
      style={{ ["--flash" as string]: fg, gap: 3, minWidth: 56, padding: "8px 8px", borderRadius: 14, background: bg }}
    >
      <span style={{ font: `700 11px ${FIGTREE}`, color: fg, letterSpacing: "0.05em" }}>YES</span>
      <span style={{ font: `800 20px/1 ${GABARITO}`, color: fg }}>{price}</span>
    </div>
  );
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

export default function MarketRow({ event, expanded, spotlight, onToggle, onBuy }: {
  event: GlobeEvent; expanded: boolean; spotlight: string | null; onToggle: () => void; onBuy: (market: GlobeMarket, side: Side) => void;
}) {
  const cat = toMarkerCategory(event.category);
  const lead = inPlayFirst(event.markets)[0];
  const several = event.openMarkets > 1;
  const s = theme.surface;
  return (
    <div
      data-testid="market-row"
      style={{ background: s.card, border: `2px solid ${s.hairline}`, borderRadius: 18, boxShadow: `0 3px 0 ${s.rowShadow}` }}
    >
      <button
        type="button"
        onClick={onToggle}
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
          {several && lead && (
            <span data-testid="leading-outcome" className="truncate" style={{ font: `600 13px ${FIGTREE}`, color: theme.text.ink }}>
              {inPlay(lead) ? `Leading: ${lead.title}` : "Nearly settled"}
            </span>
          )}
          <span style={{ font: `500 13px ${FIGTREE}`, color: theme.text.inkQuiet, fontVariantNumeric: "tabular-nums" }}>
            {formatVolume(event.volume24hUsd)} · 24h{several ? ` · ${event.openMarkets} outcomes` : ""}
          </span>
        </div>
        {lead ? <Pill price={formatCents(lead.yesPriceUsd)} /> : <span style={{ font: `600 13px ${FIGTREE}`, color: theme.text.inkQuiet }}>Closed</span>}
      </button>
      {expanded && <Outcomes event={event} spotlight={spotlight} onBuy={onBuy} />}
    </div>
  );
}
