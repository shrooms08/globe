"use client";

// Under Sports: the 8 busiest leagues as chips, then "More" with the rest in a scrollable list. Each shows its event count.
// The 8 are worked out again on each data update, but a league already shown keeps its place while it stays near the
// top, so the chips don't jump around on every refresh.
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { theme } from "@/theme";
import { formatCount } from "@/lib/globe-data";
import type { League } from "@/lib/leagues";
import { Chip } from "./Chips";
import { MORE_ICON } from "./icons";

const FIGTREE = "var(--font-figtree), sans-serif";
const SHOWN = 8;
const KEEP_WITHIN = 12; // a shown league stays while it ranks in the top 12

/** The leagues to show as chips: last time's, in last time's order, while they stay near the top; new ones after. */
function useSteadyTop(leagues: League[]): League[] {
  const last = useRef<string[]>([]);
  return useMemo(() => {
    const rank = new Map(leagues.map((l, i) => [l.code, i]));
    const kept = last.current.filter((c) => (rank.get(c) ?? Infinity) < KEEP_WITHIN).slice(0, SHOWN);
    const added = leagues.map((l) => l.code).filter((c) => !kept.includes(c)).slice(0, SHOWN - kept.length);
    const codes = [...kept, ...added];
    last.current = codes;
    const by = new Map(leagues.map((l) => [l.code, l]));
    return codes.map((c) => by.get(c)!);
  }, [leagues]);
}

export default memo(function LeagueChips({ leagues, league, onLeague, className = "w-full px-5 sm:w-auto sm:px-0" }: {
  leagues: League[];
  league: string | null;
  onLeague: (code: string | null) => void;
  className?: string;
}) {
  const top = useSteadyTop(leagues);
  const rest = leagues.filter((l) => !top.includes(l));
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<{ left: number; bottom: number } | null>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const inside = (n: Node) => moreRef.current?.contains(n) || listRef.current?.contains(n);
    const onDoc = (e: PointerEvent) => { if (!inside(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation(); // Esc closes the list only
      setOpen(false);
    };
    document.addEventListener("pointerdown", onDoc);
    document.addEventListener("keydown", onKey, { capture: true });
    return () => {
      document.removeEventListener("pointerdown", onDoc);
      document.removeEventListener("keydown", onKey, { capture: true });
    };
  }, [open]);

  const pick = (code: string) => {
    onLeague(code === league ? null : code); // tapping the selected league again shows all of Sports
    setOpen(false);
  };
  const toggle = () => {
    // Fixed above the More chip, so a scrolling row cannot clip it; kept on screen on narrow phones.
    const r = moreRef.current?.getBoundingClientRect();
    if (r) setAt({ left: Math.max(12, Math.min(r.left, window.innerWidth - 272)), bottom: window.innerHeight - r.top + 10 });
    setOpen((o) => !o);
  };
  const fromRest = rest.find((l) => l.code === league);
  const s = theme.surface;

  return (
    <div data-testid="league-chips" className={`pointer-events-auto relative flex gap-2 overflow-x-auto pb-1 pt-0.5 [scrollbar-width:none] ${className}`}>
      {top.map((l, i) => (
        <Chip key={l.code} small place={i} testId={`league-${l.code}`} label={l.name} count={formatCount(l.events)} selected={league === l.code} onClick={() => pick(l.code)} />
      ))}
      {rest.length > 0 && (
        <div ref={moreRef} className="relative flex-none">
          <Chip
            small
            place={top.length}
            testId="league-more"
            label={fromRest ? fromRest.name : "More"}
            count={fromRest ? formatCount(fromRest.events) : formatCount(rest.length)}
            icon={fromRest ? undefined : { path: MORE_ICON, color: theme.text.onDarkQuiet }}
            selected={!!fromRest}
            ariaExpanded={open}
            onClick={toggle}
          />
          {open && at && (
            <div
              ref={listRef}
              data-testid="league-list"
              role="listbox"
              aria-label="More leagues"
              className="fixed z-10 flex w-[260px] flex-col overflow-y-auto rounded-[22px] p-2 [scrollbar-width:thin]"
              style={{ left: at.left, bottom: at.bottom, maxHeight: "min(420px, 55vh)", background: s.chip, border: `1.5px solid ${s.chipBorder}`, boxShadow: `0 3px 0 ${s.navyButtonEdge}`, fontFamily: FIGTREE }}
            >
              {rest.map((l) => (
                <button
                  key={l.code}
                  type="button"
                  role="option"
                  aria-selected={league === l.code}
                  data-testid={`league-${l.code}`}
                  onClick={() => pick(l.code)}
                  className="flex min-h-11 flex-none cursor-pointer items-center justify-between gap-3 rounded-2xl px-3 text-left text-[15px] font-semibold"
                  style={{ background: league === l.code ? s.primary : "transparent", color: league === l.code ? theme.text.ink : theme.text.onDark }}
                >
                  <span className="min-w-0 truncate">{l.name}</span>
                  <span className="flex-none text-[13px] tabular-nums" style={{ color: league === l.code ? theme.text.inkQuiet : theme.text.onDarkQuiet }}>{formatCount(l.events)}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
});
