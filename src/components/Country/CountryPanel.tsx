"use client";

// A country in the side panel (screen "02 Country open"), and the trade opened from it.
// Header (code badge, name, "N live events · mostly <category>", 24h volume, rank), top markets by 24h volume
// (up to 8, rows expand to outcomes), "See all N events" (loads /api/countries/<CODE>), prices time, Nearby.
// Follows the category filter: list, counts and header numbers are for the chosen category. With sports events in two or
// more leagues, a row of league pills narrows the list further (the league is shared with the home screen's league chips).
import dynamic from "next/dynamic";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { theme, type MarkerCategory } from "@/theme";
import {
  CATEGORY_NAME, countryCategories, countryStats, distanceKm, formatCount, formatVolume, ordinal, toMarkerCategory, withThe,
  type GlobeEvent, type GlobeFile, type GlobeMarket,
} from "@/lib/globe-data";
import { CATEGORY_ICON } from "@/components/Home/icons";
import { leagueName, leaguesIn } from "@/lib/leagues";
import { ANCHOR_OVERRIDES } from "@/components/Planet/anchors";
import { MOBILE_BREAKPOINT, type SheetStop } from "@/components/Planet/layout";
import Skeleton from "@/components/Skeleton";
import type { OrderPreview, Side } from "@/lib/trade";
import type { WalletState } from "@/components/Wallet/useWallet";
import type { OrderControl } from "@/components/Trade/useOrder";
import MarketRow from "./MarketRow";
import { useCountryFile } from "./useCountryFile";
import { useLivePrices } from "./useLivePrices";
import ShareButton from "./ShareButton";
import { CloseButton, StatCard, View } from "./Views";

const GABARITO = "var(--font-gabarito), sans-serif";
const FIGTREE = "var(--font-figtree), sans-serif";
const TradePanel = dynamic(() => import("@/components/Trade/TradePanel"), { ssr: false });
const TOP_ROWS = 8;
const NEARBY = 4;
const LONG_NAME = 9; // longer country names are smaller and may take two lines
const FLIGHT_MS = 1200; // the planet flying to the country, with a little to spare
const ROWS_PER_FRAME = 2;

/** A market to show opened, and perhaps one of its outcomes. */
export type Focus = { eventId: string; marketId: string | null };
/** preview: made-up numbers, from the development demo only. */
export type Trade = { event: GlobeEvent; market: GlobeMarket; side: Side; preview?: OrderPreview };

const anchorOf = (c: { code: string; lat: number; lng: number }) => ANCHOR_OVERRIDES[c.code] ?? { lat: c.lat, lng: c.lng };

/**
 * How many rows may be on the page: a few more each frame, because all of them at once is one long frame while the planet
 * flies. On phones they are out of sight at first, so they wait until it has landed or the sheet comes up.
 */
function useRowsIn(total: number, inSight: boolean) {
  const [count, setCount] = useState(0);
  const [landed, setLanded] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setLanded(true), window.innerWidth < MOBILE_BREAKPOINT ? FLIGHT_MS : 0);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (count >= total || !(landed || inSight)) return;
    const raf = requestAnimationFrame(() => setCount(count + ROWS_PER_FRAME));
    return () => cancelAnimationFrame(raf);
  }, [count, total, landed, inSight]);
  return count;
}

function CountryPanel({
  data,
  code,
  filter,
  onFilter,
  league,
  onLeague,
  wallet,
  order,
  canTrade,
  focus,
  raised,
  startTrade,
  onSheet,
  onClose,
  onSelect,
}: {
  data: GlobeFile;
  code: string;
  filter: MarkerCategory | null;
  onFilter: (f: MarkerCategory | null) => void;
  /** A sports league narrowing the list; null: all of them. */
  league: string | null;
  onLeague: (league: string | null) => void;
  wallet: WalletState;
  order: OrderControl;
  canTrade: boolean;
  /** Open on this market (tapped in "What moved", or from a link). */
  focus: Focus | null;
  /** Phones: the sheet is above its lowest stop, so the list is in sight. */
  raised: boolean;
  /** Open on this trade (the development demo). */
  startTrade: Trade | null;
  onSheet: (s: SheetStop) => void;
  onClose: () => void;
  onSelect: (code: string) => void;
}) {
  const country = data.countries.find((c) => c.code === code)!;
  const [showAll, setShowAll] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const view = useRef(`${filter} ${league}`);
  useEffect(() => {
    if (view.current === `${filter} ${league}`) return; // only when it changes: a tapped outcome may be open already
    view.current = `${filter} ${league}`;
    setShowAll(false);
    setExpanded(null);
  }, [filter, league]);

  const [trade, setTrade] = useState<Trade | null>(startTrade);
  const [back, setBack] = useState(false); // from a trade
  const closeTrade = useCallback(() => { setBack(true); setTrade(null); }, []);
  const live = useLivePrices(code, filter, trade?.event.eventId ?? null, expanded, league);

  const stats = countryStats(data, code, filter, league);
  const needFile = showAll || filter !== null || league !== null;
  // League pills: with sports events in two or more named leagues, while all categories or Sports are showing.
  const leagues = useMemo(() => leaguesIn(country.byLeague), [country]);
  const pills = leagues.length >= 2 && (filter === null || filter === "sports");
  const { file, error } = useCountryFile(code, needFile, data.pulledAt);

  // All events in the current view. Until the country's file has loaded, the first of them: the top events start the same list.
  const events: GlobeEvent[] = useMemo(() => {
    const all = needFile && file ? file.events : country.topEvents;
    return all.filter((e) => (!filter || toMarkerCategory(e.category) === filter) && (!league || e.league === league));
  }, [filter, league, needFile, file, country]);
  const loading = needFile && !file && !error;
  // Expand the tapped outcome's market once its list is here; outside the top markets it is under "See all".
  const focused = useRef<Focus | null>(null);
  useEffect(() => {
    if (!focus || focused.current === focus) return;
    const listed = events.slice(0, TOP_ROWS).some((e) => e.eventId === focus.eventId);
    if (!listed && loading) return;
    if (!listed) setShowAll(true);
    setExpanded(focus.eventId);
    focused.current = focus;
  }, [focus, events, loading]);

  // Live prices replace the ones from the last refresh, unless a refresh has overtaken them.
  const rows = useMemo(() => (showAll ? events : events.slice(0, TOP_ROWS)).map((e) => {
    const l = live.get(e.eventId);
    return l && l.fetchedAt >= e.fetchedAt ? { ...e, ...l } : e;
  }), [showAll, events, live]);
  const rowsIn = useRowsIn(Math.max(1, rows.length), raised);
  const toggle = useCallback((e: GlobeEvent) => {
    if (expanded !== e.eventId && e.openMarkets > 1) onSheet("full"); // room to scroll the outcomes
    setExpanded(expanded === e.eventId ? null : e.eventId);
  }, [expanded, onSheet]);
  const buy = useCallback((event: GlobeEvent, market: GlobeMarket, side: Side) => { setTrade({ event, market, side }); onSheet("full"); }, [onSheet]);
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
  const catLabel = (league && leagueName(league)) || (filter ? CATEGORY_NAME[filter].toLowerCase() : null);
  const s = theme.surface;

  // The market being traded, at its newest price. Closed only when the full list of open outcomes no longer has it.
  const tradeLive = trade && live.get(trade.event.eventId);
  const tradeMarket = trade && (tradeLive?.markets.find((m) => m.marketId === trade.market.marketId) ?? trade.market);
  const tradeClosed = !!tradeLive && tradeLive.markets.length === tradeLive.openMarkets && !tradeLive.markets.some((m) => m.marketId === trade.market.marketId);

  if (trade && tradeMarket)
    return <TradePanel country={country.name} event={trade.event} market={tradeMarket} closed={tradeClosed} side={trade.side} demo={trade.preview} wallet={wallet} order={order} canTrade={canTrade} onBack={closeTrade} />;

  return (
    <View from={back ? "left" : null}>
      <div data-grip="" className="flex flex-none items-center max-sm:touch-none" style={{ gap: 14 }}>
        <div
          className="grid flex-none place-items-center"
          style={{ width: 52, height: 52, borderRadius: 16, background: s.navyButton, color: theme.text.onDark, font: `800 18px ${GABARITO}` }}
        >
          {country.code}
        </div>
        <div className="min-w-0 flex-1">
          <div
            data-testid="panel-name"
            className={country.name.length > LONG_NAME ? "text-[23px] sm:text-[30px]" : "truncate text-[32px] sm:text-[38px]"}
            style={{ fontFamily: GABARITO, fontWeight: 800, lineHeight: 1, letterSpacing: "-0.01em", textWrap: "balance" }}
          >
            {country.name}
          </div>
          <div data-testid="panel-sub" className="text-[13px] sm:text-sm" style={{ marginTop: 6, fontWeight: 600, color: theme.text.inkQuiet }}>
            {formatCount(stats.events)} live<span className="hidden sm:inline"> event{stats.events === 1 ? "" : "s"}</span> · {catLabel ?? `mostly ${CATEGORY_NAME[stats.mostly].toLowerCase()}`}
          </div>
        </div>
        <div className="flex flex-none gap-2">
          <ShareButton country={country} />
          <CloseButton onClick={onClose} />
        </div>
      </div>

      {/* On phones everything below the name scrolls together, so the list isn't squeezed. On desktop only the list does. */}
      <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-1 sm:gap-5 sm:overflow-visible">
      {stats.events > 0 && <div className="grid flex-none grid-cols-2" style={{ gap: 10 }}>
        <StatCard testId="panel-volume" value={formatVolume(stats.volume24hUsd)} label="traded in 24h" />
        <StatCard
          testId="panel-rank"
          value={stats.rank ? ordinal(stats.rank) : "–"}
          label={catLabel ? `busiest for ${catLabel} today` : "busiest country today"}
        />
      </div>}

      {/* League pills: All, then this country's leagues by 24h volume. */}
      {pills && rowsIn > 0 && (
        <div data-testid="league-pills" role="group" aria-label="Leagues" className="-mx-1 flex flex-none overflow-x-auto px-1 [scrollbar-width:none]" style={{ gap: 6 }}>
          {[{ code: null, name: "All", events: null }, ...leagues].map((l) => {
            const on = league === l.code;
            return (
              <button
                key={l.code ?? "all"}
                type="button"
                data-testid={`league-pill-${l.code ?? "all"}`}
                aria-pressed={on}
                onClick={() => onLeague(l.code)}
                className="squish flex h-11 flex-none cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 sm:h-8"
                style={{ background: on ? s.navyButton : s.softButton, color: on ? theme.text.onDark : theme.text.ink, font: `600 13px ${FIGTREE}` }}
              >
                {l.name}
                {l.events !== null && <span className="tabular-nums" style={{ color: on ? theme.text.onDarkQuiet : theme.text.inkQuiet }}>{formatCount(l.events)}</span>}
              </button>
            );
          })}
        </div>
      )}

      {/* List */}
      {rowsIn === 0 ? <div className="flex-1" /> : stats.events === 0 ? (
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
            {rows.slice(0, rowsIn).map((e, i) => (
              <MarketRow
                key={e.eventId}
                place={Math.min(i, TOP_ROWS)}
                event={e}
                expanded={expanded === e.eventId}
                spotlight={focus?.eventId === e.eventId ? focus.marketId : null}
                onToggle={toggle}
                onBuy={buy}
                showLeague={!league}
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
      {rowsIn > 0 && <div className={`flex-none flex-col ${coming ? "hidden sm:flex" : "flex"}`} style={{ gap: 10 }}>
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
      </div>}
      </div>
    </View>
  );
}

export default memo(CountryPanel);
