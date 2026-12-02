// Live counter (01 Home, top centre; 01m Home mobile, under the wordmark):
// live events · 24h volume · countries, for All or the chosen category.
import { theme } from "@/theme";
import { formatCompactUsd, formatCount, type Totals } from "@/lib/globe-data";

const FIGTREE = "var(--font-figtree), sans-serif";

function Sep() {
  return <span className="size-[3px] rounded-full sm:size-1" style={{ background: theme.surface.counterSeparator }} />;
}

export default function Counter({ totals }: { totals: Totals }) {
  const s = theme.surface;
  return (
    <div
      data-testid="counter"
      className="flex h-9 items-center gap-2.5 whitespace-nowrap rounded-full px-4 text-[13px] sm:h-11 sm:gap-3 sm:px-5 sm:text-[15px]"
      style={{
        background: s.chip,
        border: `1.5px solid ${s.chipBorder}`,
        color: theme.text.onDark,
        fontFamily: FIGTREE,
        fontWeight: 600,
        fontVariantNumeric: "tabular-nums",
      }}
    >
      <span
        className="size-2 rounded-full shadow-[0_0_0_3px_var(--ring)] sm:size-2.5 sm:shadow-[0_0_0_4px_var(--ring)]"
        style={{ background: s.live, ["--ring" as string]: s.liveRing }}
      />
      <span>
        {formatCount(totals.events)} live<span className="hidden sm:inline"> events</span>
      </span>
      <Sep />
      <span>
        {formatCompactUsd(totals.volume24hUsd)} <span className="hidden sm:inline">traded </span>in 24h
      </span>
      <Sep />
      <span>{formatCount(totals.countries)} countries</span>
    </div>
  );
}
