"use client";

// Category chips (01 Home / 01m Home mobile, bottom): All, Politics, Sports, Weather, Economics, Culture, More.
// "More" opens Esports and Other. Each chip shows its event count. Selecting a chip filters the planet.
// With a wallet that holds positions, "Mine" after All shows only the countries where it holds them.
import { memo, useEffect, useRef, useState } from "react";
import { theme, type MarkerCategory } from "@/theme";
import { CATEGORY_NAME, formatCount } from "@/lib/globe-data";
import { CATEGORY_ICON, MORE_ICON } from "./icons";

const FIGTREE = "var(--font-figtree), sans-serif";
const MAIN: MarkerCategory[] = ["politics", "sports", "weather", "economics", "culture"];
const MORE: MarkerCategory[] = ["esports", "other"];
const PIN_ICON = "M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7z M12 6.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z";

export type ChipProps = {
  label: string;
  count?: string;
  icon?: { path: string; color: string };
  selected: boolean;
  onClick: () => void;
  ariaExpanded?: boolean;
  testId: string;
  /** Place in the row, for coming in one after the other. */
  place: number;
  /** The league row: lower on wide screens, where it sits under the main chips. Phones keep the 44 px target. */
  small?: boolean;
};

export function Chip({ label, count, icon, selected, onClick, ariaExpanded, testId, place, small }: ChipProps) {
  const s = theme.surface;
  const colors = selected
    ? { bg: s.primary, fg: theme.text.ink, border: s.primary, edge: s.primaryEdge, count: theme.text.inkQuiet }
    : { bg: s.chip, fg: theme.text.onDark, border: s.chipBorder, edge: s.navyButtonEdge, count: theme.text.onDarkQuiet };
  return (
    <button
      type="button"
      data-testid={testId}
      aria-pressed={selected}
      aria-expanded={ariaExpanded}
      onClick={onClick}
      className={`press enter flex h-11 flex-none cursor-pointer items-center gap-2 whitespace-nowrap rounded-full pl-3 pr-3.5 text-[15px] sm:pl-3.5 sm:pr-4 ${small ? "sm:h-9 sm:text-sm" : ""}`}
      style={{
        background: colors.bg,
        border: `1.5px solid ${colors.border}`,
        color: colors.fg,
        ["--edge" as string]: colors.edge, ["--hover-light" as string]: 1.12, ["--rise" as string]: "12px", ["--wait" as string]: `${300 + place * 40}ms`,
        fontFamily: FIGTREE,
        fontWeight: 600,
      }}
    >
      {icon && (
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <path d={icon.path} fill={icon.color} fillRule="evenodd" />
        </svg>
      )}
      <span>{label}</span>
      {count && (
        <span className="text-[13px]" style={{ color: colors.count, fontVariantNumeric: "tabular-nums" }}>
          {count}
        </span>
      )}
    </button>
  );
}

export default memo(function Chips({
  allCount,
  counts,
  filter,
  onFilter,
  mine = null,
  onMine,
  narrowed = false,
  small = false,
  className = "w-full px-5 sm:w-auto sm:px-0",
}: {
  allCount: number;
  counts: Record<MarkerCategory, number>;
  filter: MarkerCategory | null;
  onFilter: (f: MarkerCategory | null) => void;
  /** The wallet's countries, and whether only they are shown. Null: no positions, no chip. */
  mine?: { countries: number; on: boolean } | null;
  onMine?: () => void;
  /** A league narrows the selected category: tapping that category again clears the league and keeps the category. */
  narrowed?: boolean;
  /** Wide screens, with the league row under it: the lower chips, so both rows stay clear of the planet. */
  small?: boolean;
  /** Width/padding of the row (it scrolls sideways when it does not fit). */
  className?: string;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ right: number; bottom: number } | null>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!moreOpen) return;
    const inside = (n: Node) => moreRef.current?.contains(n) || menuRef.current?.contains(n);
    const onDoc = (e: PointerEvent) => { if (!inside(e.target as Node)) setMoreOpen(false); };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation(); // Esc closes the menu only, not the open country
      setMoreOpen(false);
    };
    document.addEventListener("pointerdown", onDoc);
    document.addEventListener("keydown", onKey, { capture: true });
    return () => {
      document.removeEventListener("pointerdown", onDoc);
      document.removeEventListener("keydown", onKey, { capture: true });
    };
  }, [moreOpen]);
  const toggleMore = () => {
    // The menu is fixed-positioned above the More chip, so a scrolling chip row cannot clip it.
    const r = moreRef.current?.getBoundingClientRect();
    if (r) setMenuPos({ right: Math.max(12, window.innerWidth - r.right), bottom: window.innerHeight - r.top + 12 });
    setMoreOpen((o) => !o);
  };

  const pick = (f: MarkerCategory | null) => {
    onFilter(f === filter && !mine?.on && !narrowed ? null : f); // tapping the selected chip again returns to All
    setMoreOpen(false);
  };
  const catChip = (c: MarkerCategory, i: number) => (
    <Chip
      key={c}
      small={small}
      place={i + 1}
      testId={`chip-${c}`}
      label={CATEGORY_NAME[c]}
      count={formatCount(counts[c])}
      icon={{ path: CATEGORY_ICON[c], color: theme.category[c] }}
      selected={filter === c && !mine?.on}
      onClick={() => pick(c)}
    />
  );
  const moreSelected = filter !== null && !mine?.on && MORE.includes(filter);

  return (
    <div className={`pointer-events-auto relative flex gap-2 overflow-x-auto pb-1 pt-0.5 sm:gap-2.5 [scrollbar-width:none] ${className}`}>
      <Chip small={small} place={0} testId="chip-all" label="All" count={formatCount(allCount)} selected={filter === null && !mine?.on} onClick={() => pick(null)} />
      {mine && (
        <Chip
          small={small} place={0} testId="chip-mine" label="Mine" count={formatCount(mine.countries)} selected={mine.on}
          icon={{ path: PIN_ICON, color: theme.category.economics }}
          onClick={() => { setMoreOpen(false); onMine?.(); }}
        />
      )}
      {MAIN.map(catChip)}
      <div ref={moreRef} className="relative flex-none">
        <Chip
          small={small}
          testId="chip-more"
          place={MAIN.length + 1}
          label={moreSelected ? CATEGORY_NAME[filter] : "More"}
          count={moreSelected ? formatCount(counts[filter]) : undefined}
          icon={
            moreSelected
              ? { path: CATEGORY_ICON[filter], color: theme.category[filter] }
              : { path: MORE_ICON, color: theme.text.onDarkQuiet }
          }
          selected={moreSelected}
          ariaExpanded={moreOpen}
          onClick={toggleMore}
        />
        {moreOpen && menuPos && (
          <div
            ref={menuRef}
            data-testid="more-menu"
            className="fixed z-10 flex flex-col gap-2 rounded-[22px] p-2"
            style={{
              right: menuPos.right,
              bottom: menuPos.bottom,
              background: theme.surface.chip,
              border: `1.5px solid ${theme.surface.chipBorder}`,
              boxShadow: `0 3px 0 ${theme.surface.navyButtonEdge}`,
            }}
          >
            {MORE.map((c) => catChip(c, -8))}
          </div>
        )}
      </div>
    </div>
  );
});
