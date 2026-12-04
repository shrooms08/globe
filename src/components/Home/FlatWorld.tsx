"use client";

// Home for browsers that can't draw the planet: a short explanation and the 10 busiest countries. Everything else on the
// page (counter, chips, country panel, wallet, trading) works the same.
import { theme, type MarkerCategory } from "@/theme";
import { PANEL_SPACE_PX } from "@/components/Planet/layout";
import { countryCategories, formatCompactUsd, formatCount, type GlobeFile, type Totals } from "@/lib/globe-data";

const GABARITO = "var(--font-gabarito), sans-serif";
const FIGTREE = "var(--font-figtree), sans-serif";
const SHOWN = 10;

export default function FlatWorld({ data, filter, totals, selected, onSelect }: {
  data: GlobeFile; filter: MarkerCategory | null; totals: Totals; selected: string | null; onSelect: (code: string) => void;
}) {
  const s = theme.surface;
  const top = data.countries
    .map((c) => ({ code: c.code, name: c.name, ...(filter ? countryCategories(c)[filter] ?? { events: 0, volume24hUsd: 0 } : { events: c.activeEvents, volume24hUsd: c.volume24hUsd }) }))
    .filter((c) => c.events > 0)
    .sort((a, b) => b.volume24hUsd - a.volume24hUsd)
    .slice(0, SHOWN);
  return (
    <section
      data-testid="flat-world"
      aria-label="Busiest countries"
      className="absolute inset-x-0 bottom-[150px] top-[190px] flex justify-center px-4 pb-2 sm:right-[var(--panel)] sm:top-[140px]"
      style={{ fontFamily: FIGTREE, ["--panel" as string]: selected ? `${PANEL_SPACE_PX}px` : "0px" }}
    >
      <div className="flex max-h-full w-full max-w-[560px] flex-col gap-4 overflow-y-auto rounded-[28px] p-5 sm:p-7" style={{ background: s.panel, color: theme.text.ink, boxShadow: `0 8px 0 ${s.panelShadow}` }}>
        <div className="flex-none">
          <h1 className="text-[28px]" style={{ fontFamily: GABARITO, fontWeight: 800, lineHeight: 1.1 }}>The planet needs 3D</h1>
          <p className="mt-2 text-[15px] font-medium" style={{ color: theme.text.inkQuiet, textWrap: "pretty" }}>
            Your browser can&apos;t draw it right now, but everything else works. There are {formatCount(totals.events)} live markets in {formatCount(totals.countries)} countries, with {formatCompactUsd(totals.volume24hUsd)} traded in the last 24 hours. Pick a country to start.
          </p>
        </div>
        <ul className="flex flex-none flex-col gap-2">
          {top.map((c) => (
            <li key={c.code}>
              <button
                type="button"
                data-testid="flat-country"
                aria-pressed={selected === c.code}
                onClick={() => onSelect(c.code)}
                className="flex min-h-[52px] w-full cursor-pointer items-center gap-3 rounded-[18px] px-3 text-left"
                style={{ background: s.card, border: `2px solid ${selected === c.code ? theme.text.ink : s.hairline}` }}
              >
                <span className="grid size-9 flex-none place-items-center rounded-xl text-[13px]" style={{ background: s.navyButton, color: theme.text.onDark, fontFamily: GABARITO, fontWeight: 800 }}>{c.code}</span>
                <span className="min-w-0 flex-1 truncate text-[15px] font-bold">{c.name}</span>
                <span className="text-[13px] font-medium tabular-nums" style={{ color: theme.text.inkQuiet }}>{formatCount(c.events)} live · {formatCompactUsd(c.volume24hUsd)}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
