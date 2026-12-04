"use client";

// "What moved": the top 3 price moves for the selected chip, above the chips on Home. Tapping one opens that outcome.
import { theme } from "@/theme";
import { formatCents, type Mover, type Movers } from "@/lib/globe-data";
import { isPlainYes } from "@/lib/outcomes";

const GABARITO = "var(--font-gabarito), sans-serif";
const FIGTREE = "var(--font-figtree), sans-serif";
const SHOWN = 3;
const MIN_WINDOW_MINUTES = 30;
const TODAY_MINUTES = 20 * 60;

/** How far back the prices go, in words. Never longer than the history really is, give or take half an hour. */
function windowLabel(minutes: number): string {
  if (minutes >= TODAY_MINUTES) return "today";
  const hours = Math.max(1, Math.round(minutes / 60));
  return hours === 1 ? "in the last hour" : `in the last ${hours} hours`;
}

export default function WhatMoved({ movers, group, onPick }: { movers: Movers | undefined; group: keyof Movers["byCategory"]; onPick: (m: Mover) => void }) {
  const list = movers && movers.windowMinutes >= MIN_WINDOW_MINUTES ? (movers.byCategory[group] ?? []).slice(0, SHOWN) : [];
  if (!list.length) return null;
  const s = theme.surface;
  return (
    <section
      data-testid="what-moved"
      aria-label="What moved"
      className="pointer-events-auto flex w-full items-center gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] sm:w-auto sm:max-w-full sm:gap-2.5"
      style={{ fontFamily: FIGTREE, color: theme.text.onDark }}
    >
      <h2 className="flex-none rounded-full px-3 py-1.5 text-[13px] font-bold leading-tight" style={{ background: s.chip, border: `1.5px solid ${s.chipBorder}` }}>
        What moved
        <span data-testid="moved-window" className="block text-[12px] font-semibold" style={{ color: theme.text.onDarkQuiet }}>
          {windowLabel(movers!.windowMinutes)}
        </span>
      </h2>
      {list.map((m) => {
        const up = m.points > 0;
        const label = isPlainYes(m.outcomeTitle) ? m.eventTitle : `${m.outcomeTitle} · ${m.eventTitle}`;
        return (
          <button
            key={m.marketId}
            type="button"
            data-testid="mover"
            title={label}
            onClick={() => onPick(m)}
            className="flex h-[52px] flex-none cursor-pointer items-center gap-2.5 rounded-full pl-2.5 pr-4 text-left"
            style={{ background: s.chip, border: `1.5px solid ${s.chipBorder}`, boxShadow: `0 3px 0 ${s.navyButtonEdge}` }}
          >
            <span className="grid size-8 flex-none place-items-center rounded-full text-[12px]" style={{ background: s.primary, color: theme.text.ink, fontFamily: GABARITO, fontWeight: 800 }}>
              {m.code}
            </span>
            <span className="w-[132px] sm:w-[150px]">
              <span className="block truncate text-[13px] font-bold leading-tight">{m.name}</span>
              <span className="block truncate text-[12px] font-medium leading-tight" style={{ color: theme.text.onDarkQuiet }}>{label}</span>
            </span>
            <span
              className="rounded-full px-2 py-1 text-[12px] font-bold tabular-nums"
              style={up ? { background: theme.text.yesPill, color: theme.text.yes } : { background: theme.text.noPill, color: theme.text.no }}
            >
              {up ? "↑ +" : "↓ -"}{Math.round(Math.abs(m.points))} pts
            </span>
            <span className="text-[15px] font-bold tabular-nums">{formatCents(m.priceNow)}</span>
          </button>
        );
      })}
    </section>
  );
}
