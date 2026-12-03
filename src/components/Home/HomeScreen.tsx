"use client";

// Home screen around the planet (design screens "01 Home", "01m Home mobile") and the country view
// ("02 Country open"): wordmark, live counter, hint line and category chips on Home; the country panel,
// a "Whole world" button and the chips while a country is open. Connect wallet sits top right (left of the panel).
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import Planet from "@/components/Planet";
import CountryPanel from "@/components/Country/CountryPanel";
import { PANEL_SPACE_PX } from "@/components/Planet/layout";
import { theme, type MarkerCategory } from "@/theme";
import { toMarkerCategory, totalsFor, type GlobeFile } from "@/lib/globe-data";
import WalletButton from "@/components/Wallet/WalletButton";
import { useWallet } from "@/components/Wallet/useWallet";
import { STEP_TEXT, useOrder } from "@/components/Trade/useOrder";
import Counter from "./Counter";
import Chips from "./Chips";
import { useGlobeData } from "./useGlobeData";

const WalletPicker = dynamic(() => import("@/components/Wallet/WalletPicker"), { ssr: false });

const GABARITO = "var(--font-gabarito), sans-serif";
const FIGTREE = "var(--font-figtree), sans-serif";
const { skyGlow, sky, deepSpace } = theme.background;
// Screen 02 moves the background glow left with the planet (35% instead of 50%).
const COUNTRY_GRADIENT = `radial-gradient(120% 95% at 35% 32%, ${skyGlow} 0%, ${sky} 48%, ${deepSpace} 100%)`;

function Wordmark() {
  return (
    <div className="flex flex-col gap-[3px] sm:gap-1">
      <span
        className="text-[30px] leading-none tracking-[-0.02em] sm:text-[34px]"
        style={{ fontFamily: GABARITO, fontWeight: 800, color: theme.text.onDark }}
      >
        Globe
      </span>
      <span className="text-[13px] sm:text-sm" style={{ fontFamily: FIGTREE, fontWeight: 600, color: theme.text.onDarkQuiet }}>
        Trade the world
      </span>
    </div>
  );
}

function WholeWorldButton({ onClick, testId }: { onClick: () => void; testId: string }) {
  const s = theme.surface;
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onClick}
      className="pointer-events-auto flex h-11 flex-none cursor-pointer items-center gap-2 whitespace-nowrap rounded-full pl-3 pr-[18px] text-[15px]"
      style={{ background: s.chip, border: `1.5px solid ${s.chipBorder}`, color: theme.text.onDark, fontFamily: FIGTREE, fontWeight: 600 }}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M14.5 6l-6 6 6 6 1.5-1.5-4.5-4.5 4.5-4.5z" fill={theme.text.onDark} />
      </svg>
      Whole world
    </button>
  );
}

export default function HomeScreen({ initial }: { initial: GlobeFile }) {
  const { data, reconnecting } = useGlobeData(initial);
  const wallet = useWallet();
  const order = useOrder(wallet.sign);
  const { fills } = order;
  const { reload } = wallet;
  useEffect(() => { if (fills) reload(); }, [fills, reload]);
  const [filter, setFilter] = useState<MarkerCategory | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  const goHome = useCallback(() => setSelected(null), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") goHome(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goHome]);

  const counts = useMemo(() => {
    const c = { politics: 0, sports: 0, weather: 0, economics: 0, culture: 0, esports: 0, other: 0 } as Record<MarkerCategory, number>;
    for (const [cat, v] of Object.entries(data.totals.byCategory)) c[toMarkerCategory(cat)] += v.events;
    return c;
  }, [data]);
  const totals = useMemo(() => totalsFor(data, filter), [data, filter]);
  // A country that has no events left in newer data closes by itself.
  const open = selected !== null && data.countries.some((c) => c.code === selected);
  useEffect(() => { if (selected && !open) goHome(); }, [selected, open, goHome]);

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

      <Planet data={data} filter={filter} selected={selected} onSelect={setSelected} />

      {/* Top: wordmark (left), counter (Home only), room for the wallet button (right). On mobile in a country the
          wordmark gives way to the Whole world button. */}
      <div className="pointer-events-none absolute inset-x-[22px] top-[calc(env(safe-area-inset-top)+14px)] z-[3] flex flex-col items-start gap-5 sm:inset-x-9 sm:top-7 sm:grid sm:grid-cols-[1fr_auto_1fr] sm:items-center sm:gap-0">
        <div className={open ? "hidden sm:block" : ""}>
          <Wordmark />
        </div>
        {open && (
          <div className="sm:hidden">
            <WholeWorldButton onClick={goHome} testId="whole-world-mobile" />
          </div>
        )}
        <div
          className="self-center transition-opacity duration-300"
          style={{ opacity: open ? 0 : 1, visibility: open ? "hidden" : "visible" }}
        >
          <Counter totals={totals} />
        </div>
        <div aria-hidden="true" className="hidden sm:block" />
      </div>

      {/* Wallet: top right, or left of the panel while a country is open on desktop (screen 02). */}
      <div
        className="absolute right-[22px] top-[calc(env(safe-area-inset-top)+14px)] z-[5] sm:right-[var(--wallet-right)] sm:top-7"
        style={{ ["--wallet-right" as string]: `${open ? PANEL_SPACE_PX + 12 : 36}px` }}
      >
        <WalletButton wallet={wallet} fills={order.fills} />
      </div>
      {wallet.picking && <WalletPicker wallet={wallet} />}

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
              ? `${order.state.partly ? "Partly filled" : "Trade confirmed"}: ${order.state.order.side.toUpperCase()} on ${order.state.order.outcome}, ${order.state.order.market}`
              : "message" in order.state ? order.state.message : `${STEP_TEXT[order.state.step]}: ${order.state.order.market}`}
          </span>
          {!order.running && (
            <button type="button" onClick={order.clear} className="flex-none cursor-pointer rounded-full px-3 py-1.5 font-bold" style={{ background: theme.surface.softButton }}>OK</button>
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

      {open ? (
        <>
          {/* One chip row. Desktop: Whole world bottom-left (screen 02) with the chips beside it, left of the
              panel. Mobile: chips just above the bottom sheet (Whole world sits at the top). */}
          <div
            className="pointer-events-none absolute inset-x-0 bottom-[calc(58dvh+12px)] z-[3] flex items-center gap-3 sm:bottom-8 sm:left-9 sm:right-[var(--panel-space)]"
            style={{ ["--panel-space" as string]: `${PANEL_SPACE_PX + 12}px` }}
          >
            <div className="hidden sm:block">
              <WholeWorldButton onClick={goHome} testId="whole-world" />
            </div>
            {chips("min-w-0 flex-1 px-4 sm:px-0")}
          </div>
          <CountryPanel data={data} code={selected} filter={filter} wallet={wallet} order={order} onClose={goHome} onSelect={setSelected} />
        </>
      ) : (
        /* Home bottom: hint line and category chips. */
        <div className="pointer-events-none absolute inset-x-0 bottom-10 z-[3] flex flex-col items-center gap-3.5 sm:bottom-9 sm:gap-4">
          <span className="text-[13px] sm:text-sm" style={{ fontFamily: FIGTREE, fontWeight: 600, color: theme.text.onDarkQuiet }}>
            <span className="sm:hidden">Drag to spin · Tap a marker</span>
            <span className="hidden sm:inline">Drag to spin · Taller markers traded more today</span>
          </span>
          {chips()}
        </div>
      )}
    </>
  );
}
