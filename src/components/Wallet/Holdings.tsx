"use client";

// "You hold YES · $27.60" on a market the wallet holds, in the country panel. Tapping it opens Your world there.
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { theme } from "@/theme";
import { worthOf, type PositionsReply, type WorldPosition } from "@/lib/positions";
import { formatDollars } from "@/lib/trade";

type Holdings = { byEvent: Map<string, WorldPosition[]>; byMarket: Map<string, WorldPosition[]>; openAt: (p: WorldPosition) => void };
const NONE: Holdings = { byEvent: new Map(), byMarket: new Map(), openAt: () => {} };
const HoldingsContext = createContext<Holdings>(NONE);

export function HoldingsProvider({ reply, openAt, children }: { reply: PositionsReply | null; openAt: (p: WorldPosition) => void; children: ReactNode }) {
  const value = useMemo(() => {
    if (!reply?.positions.length) return NONE;
    const byEvent = new Map<string, WorldPosition[]>();
    const byMarket = new Map<string, WorldPosition[]>();
    for (const p of reply.positions) {
      if (p.eventId) byEvent.set(p.eventId, [...(byEvent.get(p.eventId) ?? []), p]);
      byMarket.set(p.marketId, [...(byMarket.get(p.marketId) ?? []), p]);
    }
    return { byEvent, byMarket, openAt };
  }, [reply, openAt]);
  return <HoldingsContext.Provider value={value}>{children}</HoldingsContext.Provider>;
}

/** The wallet's positions in one event, or in one of its markets. */
export function useHeld(eventId: string, marketId?: string) {
  const h = useContext(HoldingsContext);
  return { held: (marketId ? h.byMarket.get(marketId) : h.byEvent.get(eventId)) ?? [], openAt: h.openAt };
}

/** One tag: the side and what it is worth, or how many positions when there are several. */
export function HoldTag({ held, onOpen }: { held: WorldPosition[]; onOpen: (p: WorldPosition) => void }) {
  if (!held.length) return null;
  const first = held[0];
  const worth = held.reduce((n, p) => n + worthOf(p), 0);
  const what = held.length === 1 ? first.side.toUpperCase() : `${held.length} positions`;
  return (
    <button
      type="button"
      data-testid="you-hold"
      onClick={(e) => { e.stopPropagation(); onOpen(first); }}
      className="relative inline-flex h-7 flex-none cursor-pointer items-center gap-1.5 self-start whitespace-nowrap rounded-full px-2.5 text-xs font-bold tabular-nums after:absolute after:-inset-y-2 after:inset-x-0 after:content-['']"
      style={{ background: theme.surface.navyButton, color: theme.text.onDark, fontFamily: "var(--font-figtree), sans-serif" }}
    >
      <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7z M12 6.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z" fill={theme.category.economics} fillRule="evenodd" /></svg>
      You hold {what} · {formatDollars(worth)}
    </button>
  );
}
