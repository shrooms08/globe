"use client";

// Home screen around the planet (design screens "01 Home", "01m Home mobile") and the country view
// ("02 Country open"): wordmark, live counter, hint line and category chips on Home; the country panel,
// a "Whole world" button and the chips while a country is open. Connect wallet sits top right (left of the panel).
import dynamic from "next/dynamic";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import Planet from "@/components/Planet";
import CountryPanel, { type Focus, type Trade } from "@/components/Country/CountryPanel";
import SidePanel from "@/components/Country/SidePanel";
import { MOBILE_BREAKPOINT, PANEL_SPACE_PX, type Pin, type SheetStop } from "@/components/Planet/layout";
import { theme, type MarkerCategory } from "@/theme";
import { toMarkerCategory, totalsFor, type GlobeFile, type Mover } from "@/lib/globe-data";
import { countryTitle, HOME_TITLE } from "@/lib/share";
import WalletButton from "@/components/Wallet/WalletButton";
import { usePositions } from "@/components/Wallet/usePositions";
import { useWallet, type WalletState } from "@/components/Wallet/useWallet";
import type { WorldPosition } from "@/lib/positions";
import { HoldingsProvider } from "@/components/Wallet/Holdings";
import type { Opened } from "@/components/Wallet/PositionsPanel";
import { useFillMoment } from "@/components/Trade/useFillMoment";
import { orderName, STEP_TEXT, useOrder, type OrderControl } from "@/components/Trade/useOrder";
import Counter from "./Counter";
import Chips from "./Chips";
import Hint from "./Hint";
import { useAddress } from "./useAddress";
import { useGlobeData } from "./useGlobeData";
import { useLinger } from "./useLinger";
import { useMineTotals } from "./useMineTotals";
import LeagueChips from "./LeagueChips";
import { countriesIn, knownLeague, leagueName, leaguesIn } from "@/lib/leagues";
import { useRipples } from "./useRipples";
import { useWhereAmI } from "./useWhereAmI";
import { useWide } from "./useWide";
import FlatWorld from "./FlatWorld";
import WarmText from "./WarmText";
import WhatMoved from "./WhatMoved";
import YouAreIn from "./YouAreIn";

const WalletPicker = dynamic(() => import("@/components/Wallet/WalletPicker"), { ssr: false });
const PositionsPanel = dynamic(() => import("@/components/Wallet/PositionsPanel"), { ssr: false });

/** A made-up order for looking at the trade screens: /?demo=filled, partial or none. Development only. */
export type Demo = { order: Pick<OrderControl, "state" | "running" | "clear" | "cancel" | "confirm">; wallet: Partial<WalletState>; trade: Trade };
export type DemoProps = { data: GlobeFile; onDemo: (d: Demo | null) => void; onOpen: (code: string) => void };
const DemoOrder: ComponentType<DemoProps> | null = process.env.NODE_ENV === "production" ? null : dynamic(() => import("@/components/Trade/DemoOrder"), { ssr: false });
/** Your world on made-up positions, with no wallet: /?demo=world. Development only. */
const DemoWorld: ComponentType<{ onWorld: (source: string | null, open: boolean) => void }> | null =
  process.env.NODE_ENV === "production" ? null : dynamic(() => import("@/components/Wallet/DemoWorld"), { ssr: false });

/** A country's name: from the map data, or the browser's own list for one with no live markets. */
const regionNames = typeof Intl.DisplayNames === "function" ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
const regionName = (code: string) => { try { return regionNames?.of(code) ?? code; } catch { return code; } };

/** From /country/FR?event=...: what to open once the planet has come in. */
export type CountryLink = { code: string; eventId: string | null };
const LINK_AFTER_MS = 1500; // the land has risen
const NOTE_MS = 8000;
const SEE_FLIGHT_MS = 1200; // phones: the sheet stays lowered this long, for the planet's flight to a position's country

const HINT_KEY = "globe-hint-gone";
const PANEL_LEAVES_MS = 360;

const GABARITO = "var(--font-gabarito), sans-serif";
const FIGTREE = "var(--font-figtree), sans-serif";
const { skyGlow, sky, deepSpace } = theme.background;
// Screen 02 moves the background glow left with the planet (35% instead of 50%).
const COUNTRY_GRADIENT = `radial-gradient(120% 95% at 35% 32%, ${skyGlow} 0%, ${sky} 48%, ${deepSpace} 100%)`;

/** The lockup: the mark and "Trade the Globe". As tall as the old two-line wordmark, so nothing below it moves. */
function Wordmark() {
  return (
    <div className="flex h-[45px] items-center gap-1.5 min-[390px]:gap-2 sm:h-[53px] sm:gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/globe-symbol.svg" alt="Globe" width={91} height={44} className="h-7 w-auto sm:h-11" />
      <span
        className="whitespace-nowrap text-[18px] leading-none tracking-[-0.01em] min-[390px]:text-[20px] sm:text-[30px]"
        style={{ fontFamily: GABARITO, fontWeight: 800, color: theme.text.tagline, textShadow: `0 2px 0 ${theme.surface.navyButtonEdge}` }}
      >
        Trade the Globe
      </span>
    </div>
  );
}

function WholeWorldButton({ onClick, testId, className }: { onClick: () => void; testId: string; className: string }) {
  const s = theme.surface;
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onClick}
      className={`press enter pointer-events-auto h-11 flex-none cursor-pointer items-center gap-2 whitespace-nowrap rounded-full pl-3 pr-[18px] text-[15px] ${className}`}
      style={{ ["--edge" as string]: s.navyButtonEdge, ["--rise" as string]: "8px", background: s.chip, border: `1.5px solid ${s.chipBorder}`, color: theme.text.onDark, fontFamily: FIGTREE, fontWeight: 600 }}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M14.5 6l-6 6 6 6 1.5-1.5-4.5-4.5 4.5-4.5z" fill={theme.text.onDark} />
      </svg>
      Whole world
    </button>
  );
}

export default function HomeScreen({ initial, link, note: firstNote }: { initial: GlobeFile; link: CountryLink | null; note: string | null }) {
  const { data, reconnecting } = useGlobeData(initial);
  const realWallet = useWallet();
  const realOrder = useOrder(realWallet.sign);
  const [demo, setDemo] = useState<Demo | null>(null);
  const wallet = useMemo(() => (demo ? { ...realWallet, ...demo.wallet } : realWallet), [realWallet, demo]); // for the side panel
  const order = useMemo(() => (demo ? { ...realOrder, ...demo.order } : realOrder), [realOrder, demo]);
  const moment = useFillMoment(order);
  const { fills } = order;
  const { reload, positions, showPositions, closePositions } = realWallet;
  useEffect(() => { if (fills) reload(); }, [fills, reload]);
  const [filter, setFilterOnly] = useState<MarkerCategory | null>(null);
  const [mine, setMine] = useState(false); // only the countries where the wallet holds positions
  const [league, setLeagueOnly] = useState<string | null>(null); // a sports league, under the Sports chip
  const setFilter = useCallback((f: MarkerCategory | null) => { setMine(false); setLeagueOnly(null); setFilterOnly(f); }, []);
  const toggleMine = useCallback(() => { setFilterOnly(null); setLeagueOnly(null); setMine((m) => !m); }, []);
  /** A league, or null for all of Sports. A league always comes with the Sports category. */
  const chooseLeague = useCallback((l: string | null) => { setMine(false); setFilterOnly("sports"); setLeagueOnly(l); }, []);
  /** The country panel's pills: "All" only drops the league, whatever category is showing. */
  const panelLeague = useCallback((l: string | null) => (l ? chooseLeague(l) : setLeagueOnly(null)), [chooseLeague]);
  const [selected, setSelected] = useState<string | null>(null);
  const [focus, setFocus] = useState<Focus | null>(null); // the market to show opened in the panel
  const where = useWhereAmI();
  const here = data.countries.find((c) => c.code === where?.country && c.activeEvents > 0);
  const [flat, setFlat] = useState(false); // no WebGL: a list of countries instead of the planet
  const onUnsupported = useCallback(() => setFlat(true), []);
  const ripples = useRipples(data, filter ?? "all");
  const [sheet, setSheet] = useState<SheetStop>("peek"); // phones: how far the country's panel is up
  const [zoomed, setZoomed] = useState(false);
  const [reset, setReset] = useState(0);
  const [hintGone, setHintGone] = useState(false); // after the first drag, for this session
  useEffect(() => { if (sessionStorage.getItem(HINT_KEY)) setHintGone(true); }, []);
  const onDragged = useCallback(() => {
    sessionStorage.setItem(HINT_KEY, "1");
    setHintGone(true);
  }, []);

  const select = useCallback((code: string | null) => { closePositions(); setFocus(null); setSelected(code); }, [closePositions]);
  // Your world: the wallet's positions, or made-up ones in the development preview.
  const [demoWorld, setDemoWorld] = useState<{ source: string | null } | null>(null);
  const onDemoWorld = useCallback((source: string | null, openIt: boolean) => { setDemoWorld({ source }); if (openIt) showPositions(null); }, [showPositions]);
  const worldSource = demoWorld ? demoWorld.source : realWallet.address ? `/api/positions/${realWallet.address}` : null;
  const world = usePositions(worldSource, order.fills);
  const worldCount = world.reply?.totals.count ?? 0;
  const [worldAt, setWorldAt] = useState<{ code: string } | null>(null); // the country Your world scrolls to
  // One pin per country with positions: green if its total is up, red if down, a star if any of them won.
  const pins = useMemo<Pin[]>(() => {
    const reply = world.reply;
    if (!reply) return [];
    const by = new Map<string, WorldPosition[]>();
    for (const p of reply.positions) for (const code of p.countries) by.set(code, [...(by.get(code) ?? []), p]);
    return [...by].flatMap(([code, ps]) => {
      const at = data.countries.find((c) => c.code === code) ?? reply.places[code];
      if (!at) return [];
      const pnl = ps.reduce((n, p) => n + (p.pnlUsd ?? 0), 0);
      return [{ code, lat: at.lat, lng: at.lng, count: ps.length, mark: ps.some((p) => p.status === "won") ? "won" : pnl < 0 ? "down" : "up" } as Pin];
    });
  }, [world.reply, data]);
  const mineCodes = useMemo(() => (pins.length ? pins.map((p) => p.code) : null), [pins]);
  const mineOn = mine && mineCodes !== null;
  const onPin = useCallback((code: string) => { setWorldAt({ code }); showPositions(null); }, [showPositions]);
  const openAt = useCallback((p: WorldPosition) => showPositions({ marketId: p.marketId, side: p.side }), [showPositions]);
  const nameOf = useCallback((code: string) => data.countries.find((c) => c.code === code)?.name ?? regionName(code), [data]);
  const flight = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(flight.current), []);
  /**
   * A tapped position: fly to its country, and open its market if it is still live.
   * "closed" only when we know: it has a result, or the country's current markets were read and it isn't among them.
   * "unknown" when they couldn't be read: the planet flies there and nothing more is said.
   */
  const openPosition = useCallback(async (p: WorldPosition, code: string | null): Promise<Opened> => {
    const c = code ? data.countries.find((x) => x.code === code && x.activeEvents > 0) : undefined;
    if (!c) return p.status === "open" ? "unknown" : "closed"; // no live markets there to fly to
    let found: Opened = p.status !== "open" ? "closed" : !p.eventId ? "unknown" : c.topEvents.some((e) => e.eventId === p.eventId) ? "opened" : "unknown";
    if (found === "unknown" && p.eventId) {
      const f = await fetch(`/api/countries/${c.code}`).then((r) => (r.ok ? r.json() : null), () => null);
      if (Array.isArray(f?.events)) found = f.events.some((e: { eventId: string }) => e.eventId === p.eventId) ? "opened" : "closed";
    }
    if (found === "opened" && window.innerWidth < MOBILE_BREAKPOINT && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      // Phones: the sheet lowers so the flight shows, then the country opens with the market, as on wide screens.
      setFocus(null);
      setSheet("peek");
      setSelected(c.code);
      clearTimeout(flight.current);
      flight.current = setTimeout(() => {
        if (now.current.selected !== c.code || !now.current.positions) return; // they went somewhere else meanwhile
        closePositions();
        setSheet("full");
        setFocus({ eventId: p.eventId!, marketId: p.marketId });
      }, SEE_FLIGHT_MS);
      return found;
    }
    if (found === "opened") {
      closePositions();
      setSheet("full");
      setFocus({ eventId: p.eventId!, marketId: p.marketId });
    } else setFocus(null); // the planet still flies there; Your world stays open
    setSelected(c.code);
    return found;
  }, [data, closePositions]);
  const now = useRef({ selected, positions });
  useEffect(() => { now.current = { selected, positions }; });
  const goHome = useCallback(() => select(null), [select]);
  const pick = useCallback((code: string | null) => { setSheet("peek"); select(code); }, [select]);
  // A country link: the planet comes in as usual, then flies there, unless the visitor has already gone somewhere.
  const [waiting, setWaiting] = useState(link !== null);
  const [landed, setLanded] = useState(false);
  const onLanded = useCallback(() => setLanded(true), []);
  useEffect(() => {
    if (!link || !waiting || !(landed || flat)) return;
    const t = setTimeout(() => {
      setWaiting(false);
      if (link.eventId) { setFocus({ eventId: link.eventId, marketId: null }); setSheet("full"); }
      setSelected(link.code);
    }, flat ? 0 : LINK_AFTER_MS);
    return () => clearTimeout(t);
  }, [link, waiting, landed, flat]);
  useEffect(() => { if (selected) setWaiting(false); }, [selected]);
  const [note, setNote] = useState(firstNote);
  useEffect(() => {
    const t = setTimeout(() => setNote(null), NOTE_MS);
    return () => clearTimeout(t);
  }, []);
  const wholeWorld = () => (selected ? goHome() : setReset((n) => n + 1));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") (positions ? closePositions : goHome)(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [positions, closePositions, goHome]);
  const pickMover = useCallback((m: Mover) => { closePositions(); setSheet("full"); setFocus(m); setSelected(m.code); }, [closePositions]);

  const counts = useMemo(() => {
    const c = { politics: 0, sports: 0, weather: 0, economics: 0, culture: 0, esports: 0, other: 0 } as Record<MarkerCategory, number>;
    for (const [cat, v] of Object.entries(data.totals.byCategory)) c[toMarkerCategory(cat)] += v.events;
    return c;
  }, [data]);
  // A league the data no longer has is dropped.
  const leagueOn = filter === "sports" && league && (data.totals.byLeague?.[league]?.events ?? 0) > 0 ? league : null;
  const leagues = useMemo(() => leaguesIn(data.totals.byLeague), [data]);
  const leagueCodes = useMemo(() => (leagueOn ? countriesIn(data, leagueOn) : null), [data, leagueOn]);
  const mineTotals = useMineTotals(data, mineOn ? mineCodes : null);
  const allTotals = useMemo(() => {
    const l = leagueOn && data.totals.byLeague?.[leagueOn];
    return l && leagueCodes ? { events: l.events, volume24hUsd: l.volume24hUsd, countries: leagueCodes.length } : totalsFor(data, filter);
  }, [data, filter, leagueOn, leagueCodes]);
  const totals = mineTotals ?? allTotals;
  // ?league=nba on the home or a country address; an unknown value is ignored.
  useEffect(() => {
    const l = knownLeague(data, new URLSearchParams(window.location.search).get("league"));
    if (l) chooseLeague(l);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, from the address the page opened on
  // A country that has no events left in newer data closes by itself.
  const open = selected !== null && data.countries.some((c) => c.code === selected);
  useEffect(() => { if (selected && !open) goHome(); }, [selected, open, goHome]);
  const openCountry = open ? data.countries.find((c) => c.code === selected) : undefined;
  const onAddressLeague = useCallback((l: string | null) => { const k = knownLeague(data, l); if (k) chooseLeague(k); else if (leagueOn) chooseLeague(null); }, [data, chooseLeague, leagueOn]);
  useAddress(selected, openCountry ? countryTitle(openCountry) : HOME_TITLE, waiting, pick, leagueOn, onAddressLeague);

  // The side panel holds the open country and, over it, "Your positions". What it shows stays while it slides away.
  // It renders after the planet has set off, in pieces, so the flight's first frames aren't held up.
  const lastOpen = useDeferredValue(useLinger(open ? selected : null, PANEL_LEAVES_MS));
  const country = data.countries.some((c) => c.code === lastOpen) ? lastOpen : null;
  const lastPositions = useLinger(positions, PANEL_LEAVES_MS);
  const list = positions ?? (open ? null : lastPositions);
  const aside = open || positions !== null;
  const wide = useWide();
  const chipsAside = useDeferredValue(aside) && wide;
  useEffect(() => { if (positions) setSheet("full"); }, [positions]);
  useEffect(() => { if (!positions) setWorldAt(null); }, [positions]);
  const back = open || zoomed;

  const mineChip = useMemo(() => (mineCodes ? { countries: mineCodes.length, on: mineOn } : null), [mineCodes, mineOn]);
  const quiet = positions !== null; // Your world is open: the planet steps back for the pins
  const worldLine = useMemo(() => (quiet && world.reply?.totals.count ? { count: world.reply.totals.count, valueUsd: world.reply.totals.totalValueUsd, pnlUsd: world.reply.totals.totalPnlUsd } : null), [quiet, world.reply]);
  const hereShown = !!here && !reconnecting && !order.state;
  const leagueRow = filter === "sports" && !mineOn && leagues.length > 0;
  const chips = (className?: string, small = false) => (
    <Chips allCount={data.totals.activeEvents} counts={counts} filter={filter} onFilter={setFilter} mine={mineChip} onMine={toggleMine} narrowed={!!leagueOn} small={small} className={className} />
  );
  const only = mineOn ? mineCodes : leagueCodes;

  return (
    <>
      {/* Country background (glow at 35%) fades over the Home background set on <main>. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-[900ms]"
        style={{ background: COUNTRY_GRADIENT, opacity: open ? 1 : 0 }}
      />

      {flat ? (
        <FlatWorld data={only ? { ...data, countries: data.countries.filter((c) => only.includes(c.code)) } : data} filter={filter} totals={totals} selected={selected} onSelect={(code) => { setSheet("half"); select(code); }} />
      ) : (
        <Planet
          data={data} filter={filter} selected={selected} onSelect={pick} sheet={sheet} start={link ? null : here?.code ?? null} ripples={ripples}
          reset={reset} moment={moment} only={only} quiet={quiet} pins={pins} onPin={onPin} onZoomed={setZoomed} onDragged={onDragged} onUnsupported={onUnsupported} onLanded={onLanded}
        />
      )}

      {/* Top: wordmark (left), counter (Home, and on phones until the sheet covers it), room for the wallet button (right).
          On phones the wordmark gives way to the Whole world button. */}
      <div className="pointer-events-none absolute inset-x-[22px] top-[calc(env(safe-area-inset-top)+14px)] z-[3] flex flex-col items-start gap-5 sm:inset-x-9 sm:top-7 sm:grid sm:grid-cols-[1fr_auto_1fr] sm:items-center sm:gap-0">
        <div className={back ? "hidden sm:block" : ""}>
          <Wordmark />
        </div>
        {back && <WholeWorldButton onClick={wholeWorld} testId="whole-world-mobile" className="flex sm:hidden" />}
        {/* While only Your world is open, the counter stays and shows the wallet. On wide screens it moves to the left
            column then (where the Your world pill was), since the wallet button has moved into the middle. */}
        <div className={`overlay relative self-center ${open ? "sm:invisible sm:opacity-0" : worldLine ? "sm:absolute sm:left-0 sm:top-[67px]" : ""} ${aside && sheet === "full" ? "max-sm:invisible max-sm:opacity-0" : ""}`}>
          <Counter totals={totals} filter={mineOn ? null : filter} league={leagueOn ? leagueName(leagueOn) : null} world={worldLine} />
        </div>
        <div aria-hidden="true" className="hidden sm:block" />
      </div>

      {/* Where the visitor is: under the counter on mobile, under the wordmark on desktop (clear of the planet). */}
      {hereShown && here && (
        <div className="overlay" data-hidden={open || (aside && sheet === "full")}>
          <YouAreIn name={here.name} events={here.activeEvents} canTrade={where?.tradingAllowed !== false} onGo={() => pick(here.code)} />
        </div>
      )}

      {/* Your world, wide screens only: in the left column under the lockup (and "You are in"), above What moved.
          On phones the header has no room, and Your world is in the wallet menu. */}
      {worldCount > 0 && (
        <div className="overlay absolute left-9 z-[4] hidden sm:block" data-hidden={aside} style={{ top: hereShown ? 139 : 95 }}>
          <button
            type="button"
            data-testid="world-pill"
            onClick={() => showPositions(null)}
            className="press enter pointer-events-auto flex h-9 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full px-3.5 text-sm"
            style={{ ["--edge" as string]: theme.surface.navyButtonEdge, ["--wait" as string]: "300ms", background: theme.surface.chip, border: `1.5px solid ${theme.surface.chipBorder}`, color: theme.text.onDark, fontFamily: FIGTREE, fontWeight: 600 }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7z M12 6.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z" fill={theme.category.economics} fillRule="evenodd" /></svg>
            Your world · {worldCount}
          </button>
        </div>
      )}

      {/* Wallet: top right, or left of the panel while a country is open on desktop (screen 02). */}
      <div
        className="wallet-spot absolute right-[22px] top-[calc(env(safe-area-inset-top)+14px)] z-[5] sm:right-9 sm:top-7"
        data-moved={aside}
        style={{ ["--aside" as string]: `${36 - PANEL_SPACE_PX - 12}px` }}
      >
        <WalletButton wallet={realWallet} fills={order.fills} />
      </div>
      {realWallet.picking && <WalletPicker wallet={realWallet} />}

      {/* An order under way (or its outcome) while its trade panel is closed, for example after a reload. */}
      {order.state && !order.shown && (
        <div
          role="status"
          data-testid="order-notice"
          className="absolute left-1/2 top-[calc(env(safe-area-inset-top)+134px)] z-[5] flex w-max max-w-[min(440px,calc(100vw-32px))] -translate-x-1/2 items-center gap-3 rounded-[20px] px-4 py-2.5 text-sm sm:top-[88px]"
          style={{ background: theme.surface.panel, color: theme.text.ink, boxShadow: `0 4px 0 ${theme.surface.panelShadow}`, fontFamily: FIGTREE, fontWeight: 600 }}
        >
          <span>
            {order.state.step === "filled"
              ? `${order.state.partly ? "Partly filled" : "Filled"}: ${order.state.order.side.toUpperCase()} on ${orderName(order.state.order)}`
              : "message" in order.state ? order.state.message : `${STEP_TEXT[order.state.step]}: ${order.state.order.market}`}
          </span>
          {!order.running && (
            <button type="button" onClick={order.clear} className="min-h-11 min-w-11 flex-none cursor-pointer rounded-full px-3 font-bold" style={{ background: theme.surface.softButton }}>OK</button>
          )}
        </div>
      )}

      {reconnecting && (
        <div
          role="status"
          data-testid="reconnecting"
          className="pointer-events-none absolute left-1/2 top-[calc(env(safe-area-inset-top)+134px)] z-[3] -translate-x-1/2 rounded-full px-3 py-1 text-[13px] sm:top-[84px]"
          style={{ background: theme.surface.chip, border: `1.5px solid ${theme.surface.chipBorder}`, color: theme.text.onDarkQuiet, fontFamily: FIGTREE, fontWeight: 600 }}
        >
          Reconnecting…
        </div>
      )}

      {back && <WholeWorldButton onClick={wholeWorld} testId="whole-world" className={`absolute bottom-8 left-9 z-[3] hidden sm:flex ${aside ? "" : "max-[1340px]:bottom-[100px] max-[960px]:bottom-[212px]"}`} />}

      {/* Wide screens keep the chips beside an open country: next to Whole world, left of the panel. */}
      {aside && chipsAside && (
        <div
          className="fade-in pointer-events-none absolute bottom-7 left-[204px] right-[var(--panel-space)] z-[3] flex"
          style={{ ["--panel-space" as string]: `${PANEL_SPACE_PX + 12}px` }}
        >
          {chips("min-w-0 flex-1")}
        </div>
      )}
      {(country || list) && (
        <SidePanel
          testId={list ? "positions-panel" : "country-panel"} label={list ? "Your world" : `${data.countries.find((c) => c.code === country)?.name} markets`}
          leaving={!aside} stop={sheet} onStop={setSheet} onClose={positions ? closePositions : goHome}
        >
          {country && (
            <div className={list ? "hidden" : "contents"}>
              <HoldingsProvider reply={world.reply} openAt={openAt}>
              <CountryPanel
                key={country} data={data} code={country} filter={filter} onFilter={setFilter} league={leagueOn} onLeague={panelLeague} wallet={wallet} order={order} canTrade={where?.tradingAllowed !== false}
                focus={focus} raised={sheet !== "peek"} startTrade={demo?.trade ?? null} onSheet={setSheet} onClose={goHome} onSelect={select}
              />
              </HoldingsProvider>
            </div>
          )}
          {list && <PositionsPanel source={worldSource} fills={order.fills} on={list.on} at={worldAt} nameOf={nameOf} onOpen={openPosition} onConnect={realWallet.openPicker} onClose={closePositions} />}
        </SidePanel>
      )}
      <WarmText />
      {DemoWorld && <DemoWorld onWorld={onDemoWorld} />}
      {DemoOrder && <DemoOrder data={data} onDemo={setDemo} onOpen={(code) => { setSheet("full"); select(code); }} />}

      {/* Home bottom: the hint, what moved (beside the planet on wide screens), the category chips, and under Sports
          the league chips. On wide screens the league row takes the hint's room: the whole stack moves down a little
          and the hint steps aside, so nothing reaches the planet's lower edge. */}
      <div data-hidden={aside} className={`overlay pointer-events-none absolute inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+20px)] z-[3] flex flex-col items-center gap-3 sm:gap-4 ${leagueRow ? "sm:bottom-2.5" : "sm:bottom-8"}`}>
        {(note || !flat) && <div className={leagueRow ? "contents sm:hidden" : "contents"}><Hint gone={hintGone} note={note} /></div>}
        <WhatMoved movers={data.movers} group={filter ?? "all"} onPick={pickMover} />
        {chips(undefined, leagueRow)}
        {leagueRow && <LeagueChips leagues={leagues} league={leagueOn} onLeague={chooseLeague} className="w-full px-5 sm:-mt-3 sm:w-auto sm:max-w-[calc(100vw-72px)] sm:px-0" />}
      </div>
    </>
  );
}
