"use client";

// Country panel (screen "02 Country open"): right side on desktop, bottom sheet on mobile.
// Header (code badge, name, "N live events · mostly <category>", 24h volume, rank), top markets by 24h volume
// (up to 8, rows expand to outcomes), "See all N events" (loads /countries/<CODE>.json), prices time, Nearby.
// Follows the category filter: list, counts and header numbers are for the chosen category.
import { useEffect, useMemo, useState } from "react";
import { theme, type MarkerCategory } from "@/theme";
import {
  CATEGORY_NAME, countryCategories, countryStats, distanceKm, formatCount, formatVolume, ordinal, toMarkerCategory,
  type GlobeEvent, type GlobeFile,
} from "@/lib/globe-data";
import { ANCHOR_OVERRIDES } from "@/components/Planet/anchors";
import MarketRow from "./MarketRow";
import { useCountryFile } from "./useCountryFile";

const GABARITO = "var(--font-gabarito), sans-serif";
const FIGTREE = "var(--font-figtree), sans-serif";
const TOP_ROWS = 8;
const NEARBY = 4;

const anchorOf = (c: { code: string; lat: number; lng: number }) => ANCHOR_OVERRIDES[c.code] ?? { lat: c.lat, lng: c.lng };

function StatCard({ value, label, testId }: { value: string; label: string; testId: string }) {
  const s = theme.surface;
  return (
    <div style={{ padding: "14px 16px", background: s.card, border: `2px solid ${s.hairline}`, borderRadius: 18 }}>
      <div data-testid={testId} style={{ font: `800 26px/1 ${GABARITO}` }}>{value}</div>
      <div style={{ marginTop: 6, font: `500 13px ${FIGTREE}`, color: theme.text.inkQuiet }}>{label}</div>
    </div>
  );
}

export default function CountryPanel({
  data,
  code,
  filter,
  onClose,
  onSelect,
}: {
  data: GlobeFile;
  code: string;
  filter: MarkerCategory | null;
  onClose: () => void;
  onSelect: (code: string) => void;
}) {
  const country = data.countries.find((c) => c.code === code)!;
  const [showAll, setShowAll] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  useEffect(() => { setShowAll(false); setExpanded(null); }, [code, filter]);

  const stats = countryStats(data, code, filter);
  const needFile = showAll || filter !== null;
  const { file, error } = useCountryFile(code, needFile);

  // All events in the current view (null until the country file has loaded, when it is needed).
  const events: GlobeEvent[] | null = useMemo(() => {
    if (!filter && !showAll) return country.topEvents;
    if (!file) return null;
    return filter ? file.events.filter((e) => toMarkerCategory(e.category) === filter) : file.events;
  }, [filter, showAll, file, country]);
  const rows = events ? (showAll ? events : events.slice(0, TOP_ROWS)) : null;

  const nearby = useMemo(() => {
    const me = anchorOf(country);
    return data.countries
      .filter((c) => c.code !== code && (filter ? (countryCategories(c)[filter]?.events ?? 0) > 0 : c.activeEvents > 0))
      .map((c) => ({ c, d: distanceKm(me, anchorOf(c)) }))
      .sort((a, b) => a.d - b.d || a.c.code.localeCompare(b.c.code))
      .slice(0, NEARBY)
      .map((x) => x.c);
  }, [data, code, country, filter]);

  const updated = new Date(data.generatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
  const catLabel = filter ? CATEGORY_NAME[filter].toLowerCase() : null;
  const s = theme.surface;

  return (
    <aside
      data-testid="country-panel"
      aria-label={`${country.name} markets`}
      className="pointer-events-auto fixed inset-x-0 bottom-0 z-[4] flex h-[58vh] flex-col gap-4 rounded-t-[28px] p-5 pb-[calc(env(safe-area-inset-bottom)+16px)] motion-safe:animate-[sheet-in_.3s_ease-out] sm:inset-x-auto sm:bottom-8 sm:right-6 sm:top-6 sm:h-auto sm:w-[440px] sm:gap-5 sm:rounded-[28px] sm:p-7 sm:motion-safe:animate-[panel-in_.3s_ease-out]"
      style={{ background: s.panel, color: theme.text.ink, boxShadow: `0 8px 0 ${s.panelShadow}`, fontFamily: FIGTREE }}
    >
      {/* Header */}
      <div className="flex items-center" style={{ gap: 14 }}>
        <div
          className="grid flex-none place-items-center"
          style={{ width: 52, height: 52, borderRadius: 16, background: s.navyButton, color: theme.text.onDark, font: `800 18px ${GABARITO}` }}
        >
          {country.code}
        </div>
        <div className="min-w-0 flex-1">
          <div
            data-testid="panel-name"
            className="truncate text-[32px] sm:text-[40px]"
            style={{ fontFamily: GABARITO, fontWeight: 800, lineHeight: 1, letterSpacing: "-0.01em" }}
          >
            {country.name}
          </div>
          <div data-testid="panel-sub" style={{ marginTop: 6, font: `600 14px ${FIGTREE}`, color: theme.text.inkQuiet }}>
            {formatCount(stats.events)} live event{stats.events === 1 ? "" : "s"} · {catLabel ?? `mostly ${CATEGORY_NAME[stats.mostly].toLowerCase()}`}
          </div>
        </div>
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="grid flex-none cursor-pointer place-items-center rounded-full"
          style={{ width: 44, height: 44, background: s.softButton }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6.4 5L12 10.6 17.6 5 19 6.4 13.4 12 19 17.6 17.6 19 12 13.4 6.4 19 5 17.6 10.6 12 5 6.4z" fill={theme.text.ink} />
          </svg>
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2" style={{ gap: 10 }}>
        <StatCard testId="panel-volume" value={formatVolume(stats.volume24hUsd)} label="traded in 24h" />
        <StatCard
          testId="panel-rank"
          value={stats.rank ? ordinal(stats.rank) : "–"}
          label={catLabel ? `busiest for ${catLabel} today` : "busiest country today"}
        />
      </div>

      {/* List */}
      {stats.events === 0 ? (
        <p data-testid="panel-empty" style={{ margin: 0, font: `600 15px/1.4 ${FIGTREE}`, color: theme.text.inkQuiet }}>
          No {catLabel} markets in {country.name} today.
        </p>
      ) : (
        <>
          <div className="flex items-baseline justify-between">
            {showAll ? (
              <button
                type="button"
                data-testid="back-to-top"
                onClick={() => setShowAll(false)}
                className="flex cursor-pointer items-center"
                style={{ gap: 4, font: `700 15px ${FIGTREE}`, color: theme.text.link }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M14.5 6l-6 6 6 6 1.5-1.5-4.5-4.5 4.5-4.5z" fill={theme.text.link} />
                </svg>
                Top markets
              </button>
            ) : (
              <span style={{ font: `700 18px ${GABARITO}` }}>Top markets</span>
            )}
            <span style={{ font: `500 13px ${FIGTREE}`, color: theme.text.inkQuiet }}>
              {showAll ? `all ${formatCount(stats.events)} by 24h volume` : "by 24h volume"}
            </span>
          </div>
          <div data-testid="market-list" className="-mx-1 flex min-h-0 flex-1 flex-col overflow-y-auto px-1 pb-1" style={{ gap: 10 }}>
            {rows === null ? (
              <p style={{ margin: 0, font: `500 14px ${FIGTREE}`, color: theme.text.inkQuiet }}>
                {error ? `Could not load markets: ${error}` : "Loading markets…"}
              </p>
            ) : (
              rows.map((e) => (
                <MarketRow
                  key={e.eventId}
                  event={e}
                  expanded={expanded === e.eventId}
                  onToggle={() => setExpanded((x) => (x === e.eventId ? null : e.eventId))}
                />
              ))
            )}
          </div>
          {!showAll && stats.events > TOP_ROWS && (
            <button
              type="button"
              data-testid="see-all"
              onClick={() => setShowAll(true)}
              className="flex flex-none cursor-pointer items-center justify-center rounded-full"
              style={{ height: 50, background: s.navyButton, color: theme.text.onDark, font: `700 15px ${FIGTREE}`, boxShadow: `0 4px 0 ${s.navyButtonEdge}` }}
            >
              See all {formatCount(stats.events)} events
            </button>
          )}
        </>
      )}

      {/* Footer: prices time and Nearby */}
      <div className="flex flex-none flex-col" style={{ gap: 10 }}>
        <span data-testid="prices-updated" style={{ font: `500 12px ${FIGTREE}`, color: theme.text.inkQuiet }}>
          Prices updated {updated}
        </span>
        {nearby.length > 0 && (
          <div className="flex items-center" style={{ gap: 8 }}>
            <span className="flex-none" style={{ font: `700 13px ${FIGTREE}`, color: theme.text.inkQuiet }}>Nearby</span>
            <div data-testid="nearby" className="flex min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]" style={{ gap: 6 }}>
              {nearby.map((c) => (
                <button
                  key={c.code}
                  type="button"
                  data-code={c.code}
                  onClick={() => onSelect(c.code)}
                  className="flex flex-none cursor-pointer items-center rounded-full"
                  style={{ gap: 6, height: 32, padding: "0 12px 0 6px", background: s.softButton, color: theme.text.ink, font: `600 13px ${FIGTREE}` }}
                >
                  <span
                    className="grid place-items-center rounded-full"
                    style={{ minWidth: 22, height: 22, padding: "0 4px", background: s.navyButton, color: theme.text.onDark, font: `800 10px ${GABARITO}` }}
                  >
                    {c.code}
                  </span>
                  {c.name}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
