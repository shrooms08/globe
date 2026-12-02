"use client";

// Home screen around the planet (design screens "01 Home" and "01m Home mobile"):
// wordmark top left, live counter top centre (under the wordmark on mobile), hint line and category chips
// at the bottom. The Connect wallet slot (top right) is intentionally left empty for now.
import { useEffect, useMemo, useState } from "react";
import Planet from "@/components/Planet";
import { theme, type MarkerCategory } from "@/theme";
import { toMarkerCategory, totalsFor, type GlobeFile } from "@/lib/globe-data";
import Counter from "./Counter";
import Chips from "./Chips";

const GABARITO = "var(--font-gabarito), sans-serif";
const FIGTREE = "var(--font-figtree), sans-serif";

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

export default function HomeScreen() {
  const [data, setData] = useState<GlobeFile | null>(null);
  const [filter, setFilter] = useState<MarkerCategory | null>(null);

  useEffect(() => {
    fetch("/globe.json")
      .then((res) => {
        if (!res.ok) throw new Error(`GET /globe.json failed: HTTP ${res.status}`);
        return res.json() as Promise<GlobeFile>;
      })
      .then(setData)
      .catch((err) => console.error(err));
  }, []);

  const counts = useMemo(() => {
    const c = { politics: 0, sports: 0, weather: 0, economics: 0, culture: 0, esports: 0, other: 0 } as Record<MarkerCategory, number>;
    if (data) for (const [cat, v] of Object.entries(data.totals.byCategory)) c[toMarkerCategory(cat)] += v.events;
    return c;
  }, [data]);
  const totals = useMemo(() => (data ? totalsFor(data, filter) : null), [data, filter]);

  return (
    <>
      <Planet data={data} filter={filter} />

      {/* Top: wordmark (left), counter (centre on desktop, under the wordmark on mobile), empty wallet slot (right). */}
      <div className="pointer-events-none absolute inset-x-[22px] top-[calc(env(safe-area-inset-top)+14px)] z-[3] flex flex-col items-start gap-5 sm:inset-x-9 sm:top-7 sm:grid sm:grid-cols-[1fr_auto_1fr] sm:items-center sm:gap-0">
        <Wordmark />
        <div className="self-center">{totals && <Counter totals={totals} />}</div>
        <div aria-hidden="true" className="hidden sm:block" />
      </div>

      {/* Bottom: hint line and category chips. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-10 z-[3] flex flex-col items-center gap-3.5 sm:bottom-9 sm:gap-4">
        <span className="text-[13px] sm:text-sm" style={{ fontFamily: FIGTREE, fontWeight: 600, color: theme.text.onDarkQuiet }}>
          <span className="sm:hidden">Drag to spin · Tap a marker</span>
          <span className="hidden sm:inline">Drag to spin · Taller markers traded more today</span>
        </span>
        {data && <Chips allCount={data.totals.activeEvents} counts={counts} filter={filter} onFilter={setFilter} />}
      </div>
    </>
  );
}
