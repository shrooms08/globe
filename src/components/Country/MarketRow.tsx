"use client";

// One market row (screen 02): category icon tile, event title, "$X · 24h", YES price pill in cents.
// Several open markets: the leading outcome's name is shown and the pill is its YES price.
// Clicking expands the row to list up to 3 outcomes with YES and NO prices (no Buy buttons yet).
import { useEffect, useRef, useState } from "react";
import { theme } from "@/theme";
import { formatCents, formatVolume, toMarkerCategory, type GlobeEvent } from "@/lib/globe-data";
import { CATEGORY_ICON } from "@/components/Home/icons";

const GABARITO = "var(--font-gabarito), sans-serif";
const FIGTREE = "var(--font-figtree), sans-serif";

function Pill({ label, price, kind, small }: { label: string; price: string; kind: "yes" | "no"; small?: boolean }) {
  const bg = kind === "yes" ? theme.text.yesPill : theme.text.noPill;
  const fg = kind === "yes" ? theme.text.yes : theme.text.no;
  // Brief highlight when the price changes: a new key restarts the CSS animation.
  const last = useRef(price);
  const [changes, setChanges] = useState(0);
  useEffect(() => {
    if (last.current === price) return;
    last.current = price;
    setChanges((n) => n + 1);
  }, [price]);
  return (
    <div
      key={changes}
      className={`flex flex-col items-center ${changes ? "price-changed" : ""}`}
      style={{ ["--flash" as string]: fg, gap: 3, minWidth: small ? 46 : 56, padding: small ? "5px 6px" : "8px 8px", borderRadius: small ? 11 : 14, background: bg }}
    >
      <span style={{ font: `700 ${small ? 10 : 11}px ${FIGTREE}`, color: fg, letterSpacing: "0.05em" }}>{label}</span>
      <span style={{ font: `800 ${small ? 16 : 20}px/1 ${GABARITO}`, color: fg }}>{price}</span>
    </div>
  );
}

export default function MarketRow({ event, expanded, onToggle }: { event: GlobeEvent; expanded: boolean; onToggle: () => void }) {
  const cat = toMarkerCategory(event.category);
  const lead = event.markets[0];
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
              Leading: {lead.title}
            </span>
          )}
          <span style={{ font: `500 13px ${FIGTREE}`, color: theme.text.inkQuiet, fontVariantNumeric: "tabular-nums" }}>
            {formatVolume(event.volume24hUsd)} · 24h{several ? ` · ${event.openMarkets} outcomes` : ""}
          </span>
        </div>
        {lead ? <Pill label="YES" price={formatCents(lead.yesPriceUsd)} kind="yes" /> : <span style={{ font: `600 13px ${FIGTREE}`, color: theme.text.inkQuiet }}>Closed</span>}
      </button>
      {expanded && (
        <div data-testid="outcomes" className="flex flex-col" style={{ gap: 8, padding: "0 12px 12px 68px" }}>
          {event.markets.slice(0, 3).map((m) => (
            <div key={m.marketId} className="flex items-center justify-between" style={{ gap: 10, borderTop: `1.5px solid ${s.hairline}`, paddingTop: 8 }}>
              <span className="min-w-0 flex-1" style={{ font: `600 13px/1.3 ${FIGTREE}`, color: theme.text.ink }}>{m.title}</span>
              <div className="flex flex-none" style={{ gap: 6 }}>
                <Pill label="YES" price={formatCents(m.yesPriceUsd)} kind="yes" small />
                <Pill label="NO" price={formatCents(m.noPriceUsd)} kind="no" small />
              </div>
            </div>
          ))}
          {event.openMarkets > 3 && (
            <span style={{ font: `500 12px ${FIGTREE}`, color: theme.text.inkQuiet }}>Top 3 of {event.openMarkets} outcomes</span>
          )}
        </div>
      )}
    </div>
  );
}
