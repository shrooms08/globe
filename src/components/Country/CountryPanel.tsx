"use client";

// Country panel (screen "02 Country open"): right side on desktop, bottom sheet on mobile.
// Header (code badge, name, "N live events · mostly <category>", 24h volume, rank), top markets by 24h volume
// (up to 8, rows expand to outcomes), "See all N events" (loads /api/countries/<CODE>), prices time, Nearby.
// Follows the category filter: list, counts and header numbers are for the chosen category.
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { theme, type MarkerCategory } from "@/theme";
import {
  CATEGORY_NAME, countryCategories, countryStats, distanceKm, formatCount, formatVolume, ordinal, toMarkerCategory, withThe,
  type GlobeEvent, type GlobeFile, type GlobeMarket, type Mover,
} from "@/lib/globe-data";
import { CATEGORY_ICON } from "@/components/Home/icons";
import { ANCHOR_OVERRIDES } from "@/components/Planet/anchors";
import type { SheetStop } from "@/components/Planet/layout";
import Skeleton from "@/components/Skeleton";
import type { Side } from "@/lib/trade";
import type { WalletState } from "@/components/Wallet/useWallet";
import type { OrderControl } from "@/components/Trade/useOrder";
import MarketRow from "./MarketRow";
import { useCountryFile } from "./useCountryFile";
import { useLivePrices } from "./useLivePrices";
import { useSheet } from "./useSheet";

const GABARITO = "var(--font-gabarito), sans-serif";
const FIGTREE = "var(--font-figtree), sans-serif";
const TradePanel = dynamic(() => import("@/components/Trade/TradePanel"), { ssr: false });
const TOP_ROWS = 8;
const NEARBY = 4;
const LONG_NAME = 11; // longer country names are smaller and may take two lines

const PANEL_IN_MS = 900; // opening, rows included

const anchorOf = (c: { code: string; lat: number; lng: number }) => ANCHOR_OVERRIDES[c.code] ?? { lat: c.lat, lng: c.lng };

function StatCard({ value, label, testId }: { value: string; label: string; testId: string }) {
  const s = theme.surface;
  return (
    <div style={{ padding: "14px 16px", background: s.card, border: `2px solid ${s.hairline}`, borderRadius: 18 }}>
      <div data-testid={testId} style={{ font: `800 26px/1 ${GABARITO}` }}>{value}</div>
      <div style={{ marginTop: 6, font: `500 13px ${FIGTREE}`, color: theme.text.inkQuiet }}>{label}</div>
    </div>
  );
}

export default function CountryPanel({
  data,
  code,
  leaving,
  filter,
  onFilter,
  wallet,
  order,
  canTrade,
  focus,
  sheet: stop,
  onSheet,
  onClose,
  onSelect,
}: {
  data: GlobeFile;
  code: string;
  /** Closed, and on its way out. */
  leaving: boolean;
  filter: MarkerCategory | null;
  onFilter: (f: MarkerCategory | null) => void;
  wallet: WalletState;
  order: OrderControl;
  canTrade: boolean;
  /** Open on this outcome (tapped in "What moved"). */
  focus: Mover | null;
  /** Phones: how far the sheet is up. */
  sheet: SheetStop;
  onSheet: (s: SheetStop) => void;
  onClose: () => void;
  onSelect: (code: string) => void;
}) {
  const country = data.countries.find((c) => c.code === code)!;
  const [showAll, setShowAll] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const view = useRef(`${code} ${filter}`);
  useEffect(() => {
    if (view.current === `${code} ${filter}`) return; // only when it changes: a tapped outcome may be open already
    view.current = `${code} ${filter}`;
    setShowAll(false);
    setExpanded(null);
  }, [code, filter]);

  const panel = useRef<HTMLElement>(null);
  const sheet = useSheet(panel, stop, leaving, onSheet, onClose);
  const [settled, setSettled] = useState(false); // later lists don't wait for the panel to come in
  useEffect(() => {
    const t = setTimeout(() => setSettled(true), PANEL_IN_MS);
    return () => clearTimeout(t);
  }, []);
  const [trade, setTrade] = useState<{ event: GlobeEvent; market: GlobeMarket; side: Side } | null>(null);
  useEffect(() => setTrade(null), [code]);
  const live = useLivePrices(code, filter, trade?.event.eventId ?? null, expanded);

  const stats = countryStats(data, code, filter);
  const needFile = showAll || filter !== null;
  const { file, error } = useCountryFile(code, needFile, data.pulledAt);

  // All events in the current view. Until the country's file has loaded, the first of them: the top events start the same list.
  const events: GlobeEvent[] = useMemo(() => {
    const all = needFile && file ? file.events : country.topEvents;
    return filter ? all.filter((e) => toMarkerCategory(e.category) === filter) : all;
  }, [filter, needFile, file, country]);
  const loading = needFile && !file && !error;
  // Expand the tapped outcome's market once its list is here; outside the top markets it is under "See all".
  const focused = useRef<Mover | null>(null);
  useEffect(() => {
    if (!focus || focused.current === focus) return;
    const listed = events.slice(0, TOP_ROWS).some((e) => e.eventId === focus.eventId);
    if (!listed && loading) return;
    if (!listed) setShowAll(true);
    setExpanded(focus.eventId);
    focused.current = focus;
  }, [focus, events, loading]);

  // Live prices replace the ones from the last refresh, unless a refresh has overtaken them.
  const rows = (showAll ? events : events.slice(0, TOP_ROWS)).map((e) => {
    const l = live.get(e.eventId);
    return l && l.fetchedAt >= e.fetchedAt ? { ...e, ...l } : e;
  });
  const coming = loading ? Math.max(0, Math.min(showAll ? events.length + 3 : TOP_ROWS, stats.events) - events.length) : 0;

  const nearby = useMemo(() => {
    const me = anchorOf(country);
    return data.countries
      .filter((c) => c.code !== code && (filter ? (countryCategories(c)[filter]?.events ?? 0) > 0 : c.activeEvents > 0))
      .map((c) => ({ c, d: distanceKm(me, anchorOf(c)) }))
      .sort((a, b) => a.d - b.d || a.c.code.localeCompare(b.c.code))
      .slice(0, NEARBY)
      .map((x) => x.c);
  }, [data, code, country, filter]);

  // The oldest fetch time among the prices on show, so the line never claims more than is true.
  const pricesAt = rows.length ? rows.reduce((min, e) => (e.fetchedAt < min ? e.fetchedAt : min), rows[0].fetchedAt) : data.pulledAt;
  const updated = new Date(pricesAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
  const catLabel = filter ? CATEGORY_NAME[filter].toLowerCase() : null;
  const s = theme.surface;

  // The market being traded, at its newest price. Closed only when the full list of open outcomes no longer has it.
  const tradeLive = trade && live.get(trade.event.eventId);
  const tradeMarket = trade && (tradeLive?.markets.find((m) => m.marketId === trade.market.marketId) ?? trade.market);
  const tradeClosed = !!tradeLive && tradeLive.markets.length === tradeLive.openMarkets && !tradeLive.markets.some((m) => m.marketId === trade.market.marketId);

  return (
    <aside
      ref={panel}
      data-testid="country-panel"
      data-leaving={leaving}
      data-settled={settled}
      inert={leaving}
      aria-label={`${country.name} markets`}
      className="panel pointer-events-auto fixed z-[4] flex flex-col gap-4 p-5 sm:bottom-8 sm:right-6 sm:top-6 sm:w-[440px] sm:gap-5 sm:rounded-[28px] sm:p-7"
      style={{
        ["--down" as string]: sheet.down, ["--hidden" as string]: sheet.hidden, ["--shadow" as string]: s.panelShadow,
        background: s.panel, color: theme.text.ink, fontFamily: FIGTREE,
      }}
    >
      <div className={`flex-none max-sm:touch-none ${trade ? "sm:hidden" : ""}`} {...sheet.grip}>
      {/* Mobile drag handle */}
      <button type="button" data-testid="sheet-handle" className={`${trade ? "-mb-5" : "-mb-1"} -mt-5 flex h-11 w-full cursor-grab items-center justify-center sm:hidden`} {...sheet.handle}>
        <span className="h-[5px] w-11 rounded-full opacity-40" style={{ background: theme.text.inkQuiet }} />
      </button>
      {!trade && (
      <div className="flex items-center" style={{ gap: 14 }}>
        <div
          className="grid flex-none place-items-center"
          style={{ width: 52, height: 52, borderRadius: 16, background: s.navyButton, color: theme.text.onDark, font: `800 18px ${GABARITO}` }}
        >
          {country.code}
        </div>
        <div className="min-w-0 flex-1">
          <div
            data-testid="panel-name"
            className={country.name.length > LONG_NAME ? "text-[23px] sm:text-[30px]" : "truncate text-[32px] sm:text-[40px]"}
            style={{ fontFamily: GABARITO, fontWeight: 800, lineHeight: 1, letterSpacing: "-0.01em", textWrap: "balance" }}
          >
            {country.name}
          </div>
          <div data-testid="panel-sub" style={{ marginTop: 6, font: `600 14px ${FIGTREE}`, color: theme.text.inkQuiet }}>
            {formatCount(stats.events)} live event{stats.events === 1 ? "" : "s"} · {catLabel ?? `mostly ${CATEGORY_NAME[stats.mostly].toLowerCase()}`}
          </div>
        </div>
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="squish grid flex-none cursor-pointer place-items-center rounded-full"
          style={{ width: 44, height: 44, background: s.softButton }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6.4 5L12 10.6 17.6 5 19 6.4 13.4 12 19 17.6 17.6 19 12 13.4 6.4 19 5 17.6 10.6 12 5 6.4z" fill={theme.text.ink} />
          </svg>
        </button>
      </div>
      )}
      </div>

      {trade && tradeMarket ? (
        <TradePanel country={country.name} event={trade.event} market={tradeMarket} closed={tradeClosed} side={trade.side} wallet={wallet} order={order} canTrade={canTrade} onBack={() => setTrade(null)} />
      ) : (
      /* On phones everything below the name scrolls together, so the list isn't squeezed. On desktop only the list does. */
      <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-1 sm:gap-5 sm:overflow-visible">
      {stats.events > 0 && <div className="grid flex-none grid-cols-2" style={{ gap: 10 }}>
        <StatCard testId="panel-volume" value={formatVolume(stats.volume24hUsd)} label="traded in 24h" />
        <StatCard
          testId="panel-rank"
          value={stats.rank ? ordinal(stats.rank) : "–"}
          label={catLabel ? `busiest for ${catLabel} today` : "busiest country today"}
        />
      </div>}

      {/* List */}
      {stats.events === 0 ? (
        <div data-testid="panel-empty" className="fade-in flex flex-1 flex-col items-center justify-center gap-3 py-6 text-center">
          <span className="grid size-[72px] place-items-center" style={{ background: s.softButton, clipPath: "polygon(50% 0,93.3% 25%,93.3% 75%,50% 100%,6.7% 75%,6.7% 25%)" }}>
            <svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true"><path d={CATEGORY_ICON[filter ?? "other"]} fill={theme.text.inkQuiet} fillRule="evenodd" /></svg>
          </span>
          <span style={{ font: `800 24px/1.15 ${GABARITO}`, textWrap: "balance" }}>No live {catLabel} markets in {withThe(country.name)} right now</span>
          <span className="max-w-[300px]" style={{ font: `500 14px/1.45 ${FIGTREE}`, color: theme.text.inkQuiet }}>
            New markets open every day. There {country.activeEvents === 1 ? "is 1 other live market" : `are ${formatCount(country.activeEvents)} other live markets`} here.
          </span>
          <button type="button" data-testid="show-all-categories" onClick={() => onFilter(null)} className="press mt-2 flex h-12 cursor-pointer items-center rounded-full px-[22px]" style={{ ["--edge" as string]: s.navyButtonEdge, ["--edge-h" as string]: "4px", background: s.navyButton, color: theme.text.onDark, font: `700 15px ${FIGTREE}` }}>
            Show all categories
          </button>
        </div>
      ) : (
        <>
          <div className="flex flex-none items-baseline justify-between">
            {showAll ? (
              <button
                type="button"
                data-testid="back-to-top"
                onClick={() => setShowAll(false)}
                className="squish -my-3 flex min-h-11 cursor-pointer items-center"
                style={{ gap: 4, font: `700 15px ${FIGTREE}`, color: theme.text.link }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M14.5 6l-6 6 6 6 1.5-1.5-4.5-4.5 4.5-4.5z" fill={theme.text.link} />
                </svg>
                Top markets
              </button>
            ) : (
              <span style={{ font: `700 18px ${GABARITO}` }}>Top markets</span>
            )}
            <span style={{ font: `500 13px ${FIGTREE}`, color: theme.text.inkQuiet }}>
              {showAll ? `all ${formatCount(stats.events)} by 24h volume` : "by 24h volume"}
            </span>
          </div>
          <div data-testid="market-list" className="-mx-1 flex flex-none flex-col px-1 pb-1 sm:min-h-0 sm:flex-1 sm:overflow-y-auto" style={{ gap: 10 }}>
            {rows.map((e, i) => (
                <MarketRow
                  key={`${code} ${e.eventId}`}
                  place={Math.min(i, TOP_ROWS)}
                  event={e}
                  expanded={expanded === e.eventId}
                  spotlight={focus?.eventId === e.eventId ? focus.marketId : null}
                  onToggle={() => {
                    if (expanded !== e.eventId && e.openMarkets > 1) onSheet("full"); // room to scroll the outcomes
                    setExpanded(expanded === e.eventId ? null : e.eventId);
                  }}
                  onBuy={(market, side) => { setTrade({ event: e, market, side }); onSheet("full"); }}
                />
              ))}
            {Array.from({ length: coming }, (_, i) => <Skeleton key={i} className="h-[68px] flex-none rounded-[18px]" />)}
            {needFile && error && !file && (
              <p style={{ margin: 0, font: `500 14px ${FIGTREE}`, color: theme.text.inkQuiet }}>Could not load all markets: {error}</p>
            )}
          </div>
          {!showAll && stats.events > TOP_ROWS && (
            <button
              type="button"
              data-testid="see-all"
              onClick={() => setShowAll(true)}
              className="press flex flex-none cursor-pointer items-center justify-center rounded-full"
              style={{ ["--edge" as string]: s.navyButtonEdge, ["--edge-h" as string]: "4px", height: 50, background: s.navyButton, color: theme.text.onDark, font: `700 15px ${FIGTREE}` }}
            >
              See all {formatCount(stats.events)} events
            </button>
          )}
        </>
      )}

      {/* Footer: prices time and Nearby */}
      <div className={`flex-none flex-col ${coming ? "hidden sm:flex" : "flex"}`} style={{ gap: 10 }}>
        <span data-testid="prices-updated" style={{ font: `500 12px ${FIGTREE}`, color: theme.text.inkQuiet }}>
          Prices updated {updated}
        </span>
        {nearby.length > 0 && (
          <div className="flex items-center" style={{ gap: 8 }}>
            <span className="flex-none" style={{ font: `700 13px ${FIGTREE}`, color: theme.text.inkQuiet }}>Nearby</span>
            <div data-testid="nearby" className="flex min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]" style={{ gap: 6 }}>
              {nearby.map((c) => (
                <button
                  key={c.code}
                  type="button"
                  data-code={c.code}
                  onClick={() => onSelect(c.code)}
                  className="squish flex h-11 flex-none cursor-pointer items-center rounded-full sm:h-8"
                  style={{ gap: 6, padding: "0 12px 0 6px", background: s.softButton, color: theme.text.ink, font: `600 13px ${FIGTREE}` }}
                >
                  <span
                    className="grid place-items-center rounded-full"
                    style={{ minWidth: 22, height: 22, padding: "0 4px", background: s.navyButton, color: theme.text.onDark, font: `800 10px ${GABARITO}` }}
                  >
                    {c.code}
                  </span>
                  {c.name}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      </div>
      )}
    </aside>
  );
}
