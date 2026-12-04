"use client";

// "What moved" (screens D1, M1): the top 3 price moves for the selected chip. A column left of the planet on wide screens, a
// row above the chips elsewhere (globals.css: .moved). Tapping one opens that outcome.
import { memo } from "react";
import { theme } from "@/theme";
import { formatCents, type Mover, type Movers } from "@/lib/globe-data";
import { isPlainYes } from "@/lib/outcomes";
import { moverLabel } from "@/lib/short-title";
import Roll from "./Roll";

const GABARITO = "var(--font-gabarito), sans-serif";
const SHOWN = 3;
const MIN_WINDOW_MINUTES = 30;
const TODAY_MINUTES = 20 * 60;

/** How far back the prices go, in words. Never longer than the history really is, give or take half an hour. */
function windowLabel(minutes: number): string {
  if (minutes >= TODAY_MINUTES) return "today";
  const hours = Math.max(1, Math.round(minutes / 60));
  return hours === 1 ? "last hour" : `last ${hours} hours`;
}

export default memo(function WhatMoved({ movers, group, onPick }: { movers: Movers | undefined; group: keyof Movers["byCategory"]; onPick: (m: Mover) => void }) {
  const list = movers && movers.windowMinutes >= MIN_WINDOW_MINUTES ? (movers.byCategory[group] ?? []).slice(0, SHOWN) : [];
  if (!list.length) return null;
  const s = theme.surface;
  return (
    <section
      data-testid="what-moved"
      aria-label={`What moved, ${windowLabel(movers!.windowMinutes)}`}
      className="moved pointer-events-auto flex w-full gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] sm:w-auto sm:max-w-full"
      style={{ fontFamily: "var(--font-figtree), sans-serif", color: theme.text.onDark }}
    >
      <h2 className="wide enter hidden items-center gap-2 text-[13px] font-extrabold uppercase tracking-[0.08em]" style={{ ["--wait" as string]: "480ms", color: theme.text.onDarkQuiet }}>
        <span className="size-2 rounded-full" style={{ background: s.live }} />
        <span data-testid="moved-window">What moved · {windowLabel(movers!.windowMinutes)}</span>
      </h2>
      {list.map((m, i) => {
        const up = m.points > 0;
        const points = `${up ? "▲" : "▼"} ${Math.round(Math.abs(m.points))} pts`;
        const outcome = isPlainYes(m.outcomeTitle) ? null : m.outcomeTitle;
        const price = <Roll text={formatCents(m.priceNow)} color={theme.text.onDark} />;
        return (
          <button
            key={m.marketId}
            type="button"
            data-testid="mover"
            title={`${m.name}: ${m.eventTitle}${outcome ? ` · ${outcome}` : ""}`}
            onClick={() => onPick(m)}
            className="mover press enter grid w-[196px] flex-none cursor-pointer grid-cols-[34px_minmax(0,1fr)] items-center gap-2 rounded-2xl border-[1.5px] py-2 pl-2 pr-2.5 text-left"
            style={{ background: s.chip, borderColor: s.chipBorder, ["--hover" as string]: s.chipHover, ["--hover-line" as string]: s.counterSeparator, ["--edge" as string]: s.navyButtonEdge, ["--wait" as string]: `${520 + i * 60}ms` }}
          >
            <span className="narrow grid size-[34px] place-items-center rounded-[11px] text-[13px]" style={{ background: s.panel, color: theme.text.ink, fontFamily: GABARITO, fontWeight: 800 }}>{m.code}</span>
            <span className="wide hidden size-11 items-center justify-center rounded-[14px] text-base" style={{ background: s.panel, color: theme.text.ink, fontFamily: GABARITO, fontWeight: 800 }}>{m.code}</span>
            <span className="flex min-w-0 flex-col gap-0.5">
              {/* The event first, then the outcome. */}
              <span data-testid="mover-label" className="line-clamp-2 text-[13px] font-bold" style={{ lineHeight: 1.2 }}>{moverLabel(m.eventTitle, outcome)}</span>
              <span className="text-xs font-bold tabular-nums" style={{ color: up ? theme.text.upOnDark : theme.text.downOnDark }}>{points}<span className="narrow"> · {price}</span></span>
            </span>
            <span className="wide hidden flex-col items-end gap-0.5">
              <span style={{ font: `800 24px/1 ${GABARITO}` }}>{price}</span>
              <span className="text-[11px] font-semibold tracking-[0.05em]" style={{ color: theme.text.onDarkQuiet }}>YES NOW</span>
            </span>
          </button>
        );
      })}
    </section>
  );
});
