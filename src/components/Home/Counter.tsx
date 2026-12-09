// Live counter (01 Home, top centre; 01m Home mobile, under the wordmark):
// live events · 24h volume · countries, for All or the chosen category. Digits roll when they change.
// While Your world is open it shows the wallet instead: positions · worth · up or down.
import { theme, type MarkerCategory } from "@/theme";
import { CATEGORY_NAME, formatCompactUsd, formatCount, type Totals } from "@/lib/globe-data";
import { formatDollars } from "@/lib/trade";
import Roll from "./Roll";

const FIGTREE = "var(--font-figtree), sans-serif";

function Sep() {
  return <span className="size-[3px] rounded-full sm:size-1" style={{ background: theme.surface.counterSeparator }} />;
}

/** Your world open: the wallet's summary in place of the live counts. */
export type WorldLine = { count: number; valueUsd: number; pnlUsd: number };

export default function Counter({ totals, filter, league, world }: { totals: Totals; filter: MarkerCategory | null; /** A league's name, in place of the category's. */ league?: string | null; world?: WorldLine | null }) {
  const s = theme.surface;
  const roll = (text: string) => <Roll text={text} color={theme.text.onDark} />;
  const even = world ? Math.abs(world.pnlUsd) < 0.005 : true;
  return (
    <div
      data-testid="counter"
      data-world={world ? "" : undefined}
      className="enter flex h-9 items-center gap-2.5 whitespace-nowrap rounded-full px-4 text-[13px] sm:h-11 sm:gap-3 sm:px-5 sm:text-[15px]"
      style={{
        ["--rise" as string]: "-8px", ["--wait" as string]: "200ms",
        background: s.chip, border: `1.5px solid ${s.chipBorder}`, color: theme.text.onDark, fontFamily: FIGTREE, fontWeight: 600,
      }}
    >
      <span
        className="size-2 rounded-full shadow-[0_0_0_3px_var(--ring)] sm:size-2.5 sm:shadow-[0_0_0_4px_var(--ring)]"
        style={{ background: s.live, ["--ring" as string]: s.liveRing }}
      />
      {world ? (
        <>
          <span>{world.count} position{world.count === 1 ? "" : "s"}</span>
          <Sep />
          <span>{formatDollars(world.valueUsd)}</span>
          <Sep />
          <span style={{ color: even ? theme.text.onDarkQuiet : world.pnlUsd > 0 ? theme.text.upOnDark : theme.text.downOnDark }}>
            {even ? "even" : `${world.pnlUsd > 0 ? "up" : "down"} ${formatDollars(Math.abs(world.pnlUsd))}`}
          </span>
        </>
      ) : (<>
      <span>
        {roll(formatCount(totals.events))} {league ?? (filter ? CATEGORY_NAME[filter].toLowerCase() : "live")}<span className="hidden sm:inline"> events</span>
      </span>
      <Sep />
      <span>
        {roll(formatCompactUsd(totals.volume24hUsd))} <span className="hidden sm:inline">traded </span>in 24h
      </span>
      <Sep />
      <span>{roll(formatCount(totals.countries))} {totals.countries === 1 ? "country" : "countries"}</span>
      </>)}
    </div>
  );
}
