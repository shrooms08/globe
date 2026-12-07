"use client";

// Home screen around the planet (design screens "01 Home", "01m Home mobile") and the country view
// ("02 Country open"): wordmark, live counter, hint line and category chips on Home; the country panel,
// a "Whole world" button and the chips while a country is open. Connect wallet sits top right (left of the panel).
import dynamic from "next/dynamic";
import { useCallback, useDeferredValue, useEffect, useMemo, useState, type ComponentType } from "react";
import Planet from "@/components/Planet";
import CountryPanel, { type Focus, type Trade } from "@/components/Country/CountryPanel";
import SidePanel from "@/components/Country/SidePanel";
import { PANEL_SPACE_PX, type SheetStop } from "@/components/Planet/layout";
import { theme, type MarkerCategory } from "@/theme";
import { toMarkerCategory, totalsFor, type GlobeFile, type Mover } from "@/lib/globe-data";
import { countryTitle, HOME_TITLE } from "@/lib/share";
import WalletButton from "@/components/Wallet/WalletButton";
import { useWallet, type WalletState } from "@/components/Wallet/useWallet";
import { useFillMoment } from "@/components/Trade/useFillMoment";
import { orderName, STEP_TEXT, useOrder, type OrderControl } from "@/components/Trade/useOrder";
import Counter from "./Counter";
import Chips from "./Chips";
import Hint from "./Hint";
import { useAddress } from "./useAddress";
import { useGlobeData } from "./useGlobeData";
import { useLinger } from "./useLinger";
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

/** From /country/FR?event=...: what to open once the planet has come in. */
export type CountryLink = { code: string; eventId: string | null };
const LINK_AFTER_MS = 1500; // the land has risen
const NOTE_MS = 8000;

const HINT_KEY = "globe-hint-gone";
const PANEL_LEAVES_MS = 360;

const GABARITO = "var(--font-gabarito), sans-serif";
const FIGTREE = "var(--font-figtree), sans-serif";
const { skyGlow, sky, deepSpace } = theme.background;
// Screen 02 moves the background glow left with the planet (35% instead of 50%).
const COUNTRY_GRADIENT = `radial-gradient(120% 95% at 35% 32%, ${skyGlow} 0%, ${sky} 48%, ${deepSpace} 100%)`;

/** The lockup: design "Lockup and tagline". */
function Wordmark() {
  return (
    <div className="flex items-center gap-2.5 sm:gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/globe-symbol.svg" alt="" width={91} height={44} className="h-9 w-auto sm:h-11" />
      <div className="flex flex-col gap-[3px]">
        <span className="text-[28px] leading-none tracking-[-0.02em] sm:text-[34px]" style={{ fontFamily: GABARITO, fontWeight: 800, color: theme.text.onDark }}>Globe</span>
        <span className="text-sm leading-none sm:text-base sm:leading-none" style={{ fontFamily: GABARITO, fontWeight: 700, color: theme.text.tagline, textShadow: `0 2px 0 ${theme.surface.navyButtonEdge}` }}>Trade the Globe</span>
      </div>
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
  const { reload, positions, closePositions } = realWallet;
  useEffect(() => { if (fills) reload(); }, [fills, reload]);
  const [filter, setFilter] = useState<MarkerCategory | null>(null);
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
  const totals = useMemo(() => totalsFor(data, filter), [data, filter]);
  // A country that has no events left in newer data closes by itself.
  const open = selected !== null && data.countries.some((c) => c.code === selected);
  useEffect(() => { if (selected && !open) goHome(); }, [selected, open, goHome]);
  const openCountry = open ? data.countries.find((c) => c.code === selected) : undefined;
  useAddress(selected, openCountry ? countryTitle(openCountry) : HOME_TITLE, waiting, pick);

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
  const back = open || zoomed;

  const chips = (className?: string) => (
    <Chips allCount={data.totals.activeEvents} counts={counts} filter={filter} onFilter={setFilter} className={className} />
  );

  return (
    <>
      {/* Country background (glow at 35%) fades over the Home background set on <main>. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-[900ms]"
        style={{ background: COUNTRY_GRADIENT, opacity: open ? 1 : 0 }}
      />

      {flat ? (
        <FlatWorld data={data} filter={filter} totals={totals} selected={selected} onSelect={(code) => { setSheet("half"); select(code); }} />
      ) : (
        <Planet
          data={data} filter={filter} selected={selected} onSelect={pick} sheet={sheet} start={link ? null : here?.code ?? null} ripples={ripples}
          reset={reset} moment={moment} onZoomed={setZoomed} onDragged={onDragged} onUnsupported={onUnsupported} onLanded={onLanded}
        />
      )}

      {/* Top: wordmark (left), counter (Home, and on phones until the sheet covers it), room for the wallet button (right).
          On phones the wordmark gives way to the Whole world button. */}
      <div className="pointer-events-none absolute inset-x-[22px] top-[calc(env(safe-area-inset-top)+14px)] z-[3] flex flex-col items-start gap-5 sm:inset-x-9 sm:top-7 sm:grid sm:grid-cols-[1fr_auto_1fr] sm:items-center sm:gap-0">
        <div className={back ? "hidden sm:block" : ""}>
          <Wordmark />
        </div>
        {back && <WholeWorldButton onClick={wholeWorld} testId="whole-world-mobile" className="flex sm:hidden" />}
        <div className={`overlay self-center ${aside ? "sm:invisible sm:opacity-0" : ""} ${aside && sheet === "full" ? "max-sm:invisible max-sm:opacity-0" : ""}`}>
          <Counter totals={totals} filter={filter} />
        </div>
        <div aria-hidden="true" className="hidden sm:block" />
      </div>

      {/* Where the visitor is: under the counter on mobile, under the wordmark on desktop (clear of the planet). */}
      {here && !reconnecting && !order.state && (
        <div className="overlay" data-hidden={open || (aside && sheet === "full")}>
          <YouAreIn name={here.name} events={here.activeEvents} canTrade={where?.tradingAllowed !== false} onGo={() => pick(here.code)} />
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
          testId={list ? "positions-panel" : "country-panel"} label={list ? "Your positions" : `${data.countries.find((c) => c.code === country)?.name} markets`}
          leaving={!aside} stop={sheet} onStop={setSheet} onClose={positions ? closePositions : goHome}
        >
          {country && (
            <div className={list ? "hidden" : "contents"}>
              <CountryPanel
                key={country} data={data} code={country} filter={filter} onFilter={setFilter} wallet={wallet} order={order} canTrade={where?.tradingAllowed !== false}
                focus={focus} raised={sheet !== "peek"} startTrade={demo?.trade ?? null} onSheet={setSheet} onClose={goHome} onSelect={select}
              />
            </div>
          )}
          {list && realWallet.address && <PositionsPanel address={realWallet.address} fills={order.fills} on={list.on} onClose={closePositions} />}
        </SidePanel>
      )}
      <WarmText />
      {DemoOrder && <DemoOrder data={data} onDemo={setDemo} onOpen={(code) => { setSheet("full"); select(code); }} />}

      {/* Home bottom: the hint, what moved (beside the planet on wide screens), and the category chips. */}
      <div data-hidden={aside} className="overlay pointer-events-none absolute inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+20px)] z-[3] flex flex-col items-center gap-3 sm:bottom-8 sm:gap-4">
        {(note || !flat) && <Hint gone={hintGone} note={note} />}
        <WhatMoved movers={data.movers} group={filter ?? "all"} onPick={pickMover} />
        {chips()}
      </div>
    </>
  );
}
