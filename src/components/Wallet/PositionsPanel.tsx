"use client";

// "Your world" in the side panel: the wallet's positions grouped by country, with how each one stands.
import { useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { theme } from "@/theme";
import { CloseButton, Scroll, View } from "@/components/Country/Views";
import Skeleton from "@/components/Skeleton";
import { isPlainYes } from "@/lib/outcomes";
import { worthOf, type PositionStatus, type WorldPosition } from "@/lib/positions";
import { formatDollars, formatPrice } from "@/lib/trade";
import { usePositions } from "./usePositions";
import type { PositionKey } from "./useWallet";

const GABARITO = "var(--font-gabarito), sans-serif";
const LOOK_AGAIN_MS = 5_000;
const LOOKS = 5; // a new position takes a few seconds to appear
const ELSEWHERE = "";
const s = theme.surface;
const quiet = { color: theme.text.inkQuiet };
const UP = theme.text.yes;
const DOWN = s.buyNoOutline;

const worth = worthOf;
const shares = (n: number) => `${Number(n.toFixed(2))} share${n === 1 ? "" : "s"}`;
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });

/** "up $2.60" in green or "down $0.87" in red: the words carry it, not only the colour. */
function Change({ usd, testId }: { usd: number | null; testId?: string }) {
  if (usd === null) return null;
  const even = Math.abs(usd) < 0.005;
  return <span data-testid={testId} className="whitespace-nowrap font-bold" style={{ color: even ? theme.text.inkQuiet : usd > 0 ? UP : DOWN }}>{even ? "even" : `${usd > 0 ? "up" : "down"} ${formatDollars(Math.abs(usd))}`}</span>;
}

/** A button when tapping goes somewhere, otherwise just the content. */
const Tap = ({ onClick, children }: { onClick?: () => void; children: ReactNode }) => {
  const look = "flex w-full flex-col gap-2 px-3.5 pb-3 pt-3 text-left";
  return onClick ? <button type="button" onClick={onClick} className={`${look} cursor-pointer`} style={{ color: theme.text.ink }}>{children}</button> : <div className={look}>{children}</div>;
};

const STATUS: Record<Exclude<PositionStatus, "open">, { text: string; bg: string; fg: string }> = {
  won: { text: "Won · pays out automatically", bg: theme.text.yesPill, fg: theme.text.yes },
  lost: { text: "Lost", bg: theme.text.noPill, fg: DOWN },
  closed: { text: "Closed · waiting for result", bg: s.softButton, fg: theme.text.inkQuiet },
};

function Row({ p, shown, gone, onOpen, innerRef }: { p: WorldPosition; shown: boolean; gone: boolean; /** None: not on the map. */ onOpen?: () => void; innerRef?: Ref<HTMLLIElement> }) {
  const status = p.status === "open" ? null : STATUS[p.status];
  const now = p.status === "open" ? (p.valueUsd === null ? "–" : formatDollars(p.valueUsd)) : p.status === "won" ? formatDollars(worth(p)) : p.status === "lost" ? formatDollars(0) : "–";
  return (
    <li
      ref={innerRef}
      data-testid={shown ? "position-shown" : "position"}
      data-status={p.status}
      className="row list-none rounded-[18px]"
      style={{ ["--line" as string]: shown ? theme.text.link : s.hairline, ["--line-hover" as string]: s.hairlineHover, ["--edge" as string]: s.rowShadow, background: shown ? s.info : s.card }}
    >
      <Tap onClick={onOpen}>
        {status && <span data-testid="position-status" className="self-start rounded-full px-2.5 text-xs font-bold leading-6" style={{ background: status.bg, color: status.fg }}>{status.text}</span>}
        <span className="text-[15px] font-bold" style={{ lineHeight: 1.3, textWrap: "pretty" }}>{p.market}</span>
        <span className="flex items-center gap-2 text-[13px] font-semibold">
          <span className="flex-none rounded-md px-1.5" style={{ background: p.side === "yes" ? theme.text.yesPill : theme.text.noPill, color: p.side === "yes" ? theme.text.yes : DOWN, font: `800 12px/22px ${GABARITO}` }}>{p.side.toUpperCase()}</span>
          {p.outcome && !isPlainYes(p.outcome) && <span className="min-w-0 truncate">{p.outcome}</span>}
        </span>
        <span className="flex items-baseline justify-between gap-3 text-[13px] font-medium tabular-nums" style={quiet}>
          <span>{shares(p.shares)} at {formatPrice(p.avgPriceUsd)}</span>
          <span className="flex flex-none items-baseline gap-2">
            <span className="font-extrabold" style={{ color: theme.text.ink, font: `800 16px ${GABARITO}` }}>{now}</span>
            <Change usd={p.pnlUsd} />
          </span>
        </span>
        {gone && <span role="status" data-testid="market-closed" className="text-[13px] font-semibold" style={quiet}>This market has closed</span>}
      </Tap>
    </li>
  );
}

/** What tapping a position did: opened its market, found it closed, or couldn't tell (and only flew there). */
export type Opened = "opened" | "closed" | "unknown";

export default function PositionsPanel({ source, fills, on, at, nameOf, onOpen, onConnect, onClose }: {
  /** Null: no wallet. */
  source: string | null;
  fills: number;
  /** The position to highlight, if any. */
  on: PositionKey | null;
  /** The country to bring into view; a new object scrolls there again. */
  at: { code: string } | null;
  nameOf: (code: string) => string;
  /** Fly to that country, and open its market if it is still live. */
  onOpen: (p: WorldPosition, code: string | null) => Promise<Opened>;
  onConnect: () => void;
  onClose: () => void;
}) {
  const { reply, loading, failed, reload } = usePositions(source, fills);
  const list = reply?.positions;
  const [gone, setGone] = useState<Set<string>>(new Set());

  // The position to highlight: look again for a while if it isn't listed yet, then bring it into view.
  const isShown = (p: WorldPosition) => on !== null && p.marketId === on.marketId && p.side === on.side;
  const found = !!list?.some(isShown);
  const [looks, setLooks] = useState(0);
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (found) row.current?.scrollIntoView({ block: "nearest" });
    if (found || !on || !reply || looks >= LOOKS) return;
    const t = setTimeout(() => { setLooks((n) => n + 1); reload(); }, LOOK_AGAIN_MS);
    return () => clearTimeout(t);
  }, [on, found, reply, looks, reload]);

  // By country, the biggest first; won ones first inside each. A position in two countries is under both.
  const groups = useMemo(() => {
    const by = new Map<string, WorldPosition[]>();
    for (const p of list ?? []) for (const code of p.countries.length ? p.countries : [ELSEWHERE]) by.set(code, [...(by.get(code) ?? []), p]);
    return [...by]
      .map(([code, ps]) => ({ code, name: code === ELSEWHERE ? "Somewhere else" : nameOf(code), value: ps.reduce((n, p) => n + worth(p), 0), ps: ps.sort((a, b) => Number(b.status === "won") - Number(a.status === "won") || worth(b) - worth(a)) }))
      .sort((a, b) => Number(a.code === ELSEWHERE) - Number(b.code === ELSEWHERE) || b.value - a.value || a.name.localeCompare(b.name));
  }, [list, nameOf]);

  const t = reply?.totals;
  const open = async (p: WorldPosition, code: string) => {
    if ((await onOpen(p, code)) === "closed") setGone((g) => new Set(g).add(p.id));
  };
  // A pin was tapped: that country's group comes to the top.
  const groupEls = useRef(new Map<string, HTMLElement>());
  useEffect(() => {
    if (at && groups.length) groupEls.current.get(at.code)?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [at, groups.length]);
  const button = "squish flex h-11 cursor-pointer items-center justify-center rounded-full px-5 text-[15px] font-bold";
  return (
    <View from="right" testId="positions" onEscape={onClose}>
      <div data-grip="" className="flex flex-none items-start justify-between gap-3 max-sm:touch-none">
        <div className="min-w-0">
          <h2 className="text-[28px] sm:text-[32px]" style={{ fontFamily: GABARITO, fontWeight: 800, lineHeight: 1, letterSpacing: "-0.01em" }}>Your world</h2>
          {t && t.count > 0 && (
            <p data-testid="world-summary" className="mt-2 text-sm font-semibold tabular-nums" style={{ ...quiet, lineHeight: 1.4 }}>
              {/* Worth and the change stay together: if the line is too long they move to the next line as one. */}
              <span>{plural(t.count, "position")}{t.countryCount ? ` in ${t.countryCount} ${t.countryCount === 1 ? "country" : "countries"}` : ""} · </span>
              <span className="inline-block whitespace-nowrap">worth {formatDollars(t.totalValueUsd)} · <Change usd={t.totalPnlUsd} /></span>
            </p>
          )}
        </div>
        <CloseButton onClick={onClose} />
      </div>
      <Scroll>
        {!source && (
          <div data-testid="world-no-wallet" className="flex flex-col items-start gap-3 py-2">
            <p className="text-base font-semibold">Connect a wallet to see your world.</p>
            <button type="button" onClick={onConnect} className={`press ${button}`} style={{ background: s.navyButton, color: theme.text.onDark, ["--edge" as string]: s.navyButtonEdge }}>Connect wallet</button>
          </div>
        )}
        {source && loading && !reply && (
          <div role="status" aria-label="Loading your world" className="flex flex-col gap-2.5">
            <p className="text-sm font-medium" style={quiet}>Loading your world…</p>
            <Skeleton className="h-[22px] w-40 rounded-lg" />
            <Skeleton className="h-[104px] rounded-[18px]" />
            <Skeleton className="h-[104px] rounded-[18px]" />
          </div>
        )}
        {source && failed && !reply && (
          <div data-testid="world-failed" className="flex flex-col items-start gap-3 py-2">
            <p className="text-base font-semibold">We couldn&apos;t load your world just now.</p>
            <button type="button" onClick={reload} className={button} style={{ background: s.softButton }}>Try again</button>
          </div>
        )}
        {reply && t?.count === 0 && (
          <div data-testid="world-empty" className="flex flex-col items-start gap-3 py-2">
            <p className="text-base font-semibold">No positions yet. Pick a country to start.</p>
            <button type="button" data-testid="world-explore" onClick={onClose} className={`squish ${button}`} style={{ background: s.softButton }}>Explore the planet</button>
          </div>
        )}
        {groups.map((g) => (
          <section key={g.code || "elsewhere"} ref={(el) => { if (el) groupEls.current.set(g.code, el); else groupEls.current.delete(g.code); }} data-testid="world-group" data-code={g.code} aria-label={g.name} className="flex flex-none flex-col gap-2.5">
            <h3 className="flex items-center gap-2.5">
              {g.code ? (
                <span className="grid h-7 min-w-9 place-items-center rounded-lg px-1.5" style={{ background: s.navyButton, color: theme.text.onDark, font: `800 12px ${GABARITO}` }}>{g.code}</span>
              ) : (
                <span className="grid h-7 w-9 place-items-center rounded-lg" style={{ background: s.softButton }} aria-hidden="true">
                  <svg width="16" height="16" viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20z M4.1 11h3.9a16 16 0 0 1 1.3-6A8 8 0 0 0 4.1 11z M10 11h4a14 14 0 0 0-2-6.6A14 14 0 0 0 10 11z M16 11h3.9a8 8 0 0 0-5.2-6 16 16 0 0 1 1.3 6z M4.1 13a8 8 0 0 0 5.2 6 16 16 0 0 1-1.3-6z M10 13a14 14 0 0 0 2 6.6 14 14 0 0 0 2-6.6z M16 13a16 16 0 0 1-1.3 6 8 8 0 0 0 5.2-6z" fill={theme.text.inkQuiet} fillRule="evenodd" /></svg>
                </span>
              )}
              <span className="min-w-0 flex-1 truncate" style={{ font: `800 18px/1.2 ${GABARITO}` }}>{g.name}</span>
              <span className="flex-none tabular-nums" style={{ font: `800 16px ${GABARITO}` }}>{formatDollars(g.value)}</span>
            </h3>
            <ul className="flex flex-col gap-2.5">
              {g.ps.map((p) => <Row key={p.id} p={p} shown={isShown(p)} gone={gone.has(p.id)} onOpen={g.code ? () => open(p, g.code) : undefined} innerRef={isShown(p) ? row : undefined} />)}
            </ul>
          </section>
        ))}
        {reply?.truncated && <p data-testid="world-truncated" className="text-[13px] font-semibold" style={quiet}>Showing your first 100 positions.</p>}
      </Scroll>
      <div className="flex flex-none flex-col items-center gap-2 pb-1.5">
        {reply && (
          <div className="flex items-center gap-2.5 text-[13px] font-medium" style={quiet}>
            <span data-testid="world-updated">Updated {time(reply.readAt)}</span>
            <button type="button" data-testid="world-refresh" onClick={reload} disabled={loading} aria-label="Refresh your world" className="squish grid size-11 cursor-pointer place-items-center rounded-full disabled:opacity-50" style={{ background: s.softButton }}>
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.7 6.3A8 8 0 1 0 20 12h-2.2a5.8 5.8 0 1 1-1.7-4.1L13 11h7V4z" fill={theme.text.ink} /></svg>
            </button>
          </div>
        )}
        <p className="text-center text-[13px] font-medium" style={{ ...quiet, lineHeight: 1.45 }}>Each share pays $1 if its side wins. For now, you can sell positions in Jupiter&apos;s app.</p>
      </div>
    </View>
  );
}
