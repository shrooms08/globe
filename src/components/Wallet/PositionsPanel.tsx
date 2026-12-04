"use client";

// "Your positions" in the side panel (screen D12).
import { useEffect, useRef, useState } from "react";
import { theme } from "@/theme";
import { CloseButton, Scroll, StatCard, View } from "@/components/Country/Views";
import Skeleton from "@/components/Skeleton";
import { isPlainYes } from "@/lib/outcomes";
import { formatDollars, formatPrice, type Position } from "@/lib/trade";
import { usePositions } from "./usePositions";
import type { PositionKey } from "./useWallet";

const GABARITO = "var(--font-gabarito), sans-serif";
const LOOK_AGAIN_MS = 5_000;
const LOOKS = 5; // a new position takes a few seconds to appear

const signed = (usd: number) => `${usd < 0 ? "-" : "+"}${formatDollars(Math.abs(usd))}`;
const colourOf = (usd: number) => (usd < 0 ? theme.surface.buyNoOutline : theme.text.yes);
/** Null once the market has closed. */
const changeOf = (p: Position) => (p.valueUsd === null ? null : Math.round((p.valueUsd - p.shares * p.avgPriceUsd) * 100) / 100);

export default function PositionsPanel({ address, fills, on, onClose }: { address: string; fills: number; on: PositionKey | null; onClose: () => void }) {
  const [looks, setLooks] = useState(0);
  const list = usePositions(address, fills, looks);
  const s = theme.surface;

  // The position to highlight: look again for a while if it isn't listed yet, then bring it into view.
  const isShown = (p: Position) => on !== null && p.marketId === on.marketId && p.side === on.side;
  const found = Array.isArray(list) && list.some(isShown);
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (found) row.current?.scrollIntoView({ block: "nearest" });
    if (found || !on || looks >= LOOKS) return;
    const t = setTimeout(() => setLooks((n) => n + 1), LOOK_AGAIN_MS);
    return () => clearTimeout(t);
  }, [on, found, looks]);

  const quiet = { color: theme.text.inkQuiet };
  const open = Array.isArray(list) ? list.filter((p) => p.valueUsd !== null) : [];
  const total = open.reduce((n, p) => n + p.valueUsd!, 0);
  const change = open.reduce((n, p) => n + changeOf(p)!, 0);
  return (
    <View from="right" testId="positions" onEscape={onClose}>
      <div data-grip="" className="flex flex-none items-center justify-between max-sm:touch-none">
        <h2 className="text-[28px] sm:text-[32px]" style={{ fontFamily: GABARITO, fontWeight: 800, lineHeight: 1, letterSpacing: "-0.01em" }}>Your positions</h2>
        <CloseButton onClick={onClose} />
      </div>
      <Scroll>
        {list === null && (
          <div role="status" aria-label="Loading your positions" className="flex flex-col gap-2.5">
            <div className="grid grid-cols-2 gap-2.5"><Skeleton className="h-[79px] rounded-[18px]" /><Skeleton className="h-[79px] rounded-[18px]" /></div>
            <Skeleton className="h-[86px] rounded-[18px]" />
          </div>
        )}
        {list === "failed" && <p className="text-sm font-medium" style={quiet}>We couldn&apos;t load your positions. Open this again in a moment.</p>}
        {Array.isArray(list) && list.length === 0 && <p className="text-sm font-medium" style={quiet}>No open positions yet.</p>}
        {open.length > 0 && (
          <div className="grid flex-none grid-cols-2 gap-2.5">
            <StatCard value={formatDollars(total)} label="value now" />
            <StatCard value={signed(change)} label="since you bought" colour={colourOf(change)} />
          </div>
        )}
        {Array.isArray(list) && list.length > 0 && (
          <ul className="flex flex-none flex-col gap-2.5">
            {list.map((p, i) => {
              const by = changeOf(p);
              const shown = isShown(p);
              return (
                <li
                  key={p.id}
                  ref={shown ? row : undefined}
                  data-testid={shown ? "position-shown" : "position"}
                  data-calm="none"
                  className="enter flex flex-col gap-2.5 rounded-[18px] px-3.5 pb-3 pt-3.5"
                  style={{ ["--rise" as string]: "8px", ["--enter-ms" as string]: "320ms", ["--wait" as string]: `${100 + i * 40}ms`, background: shown ? s.info : s.card, border: `2px solid ${shown ? theme.text.link : s.hairline}`, boxShadow: `0 3px 0 ${s.rowShadow}` }}
                >
                  <div className="flex items-start gap-2.5">
                    <span className="flex-none rounded-lg px-2" style={{ background: p.side === "yes" ? theme.text.yesPill : theme.text.noPill, color: p.side === "yes" ? theme.text.yes : s.buyNoOutline, font: `800 12px/24px ${GABARITO}` }}>{p.side.toUpperCase()}</span>
                    <span className="min-w-0 flex-1 text-[15px] font-bold" style={{ lineHeight: 1.3, textWrap: "pretty" }}>
                      {p.market}
                      {p.outcome && !isPlainYes(p.outcome) && <span className="block font-semibold" style={quiet}>{p.outcome}</span>}
                    </span>
                    <span className="flex-none tabular-nums" style={{ font: `800 18px/1.2 ${GABARITO}` }}>{p.valueUsd === null ? "Closed" : formatDollars(p.valueUsd)}</span>
                  </div>
                  <div className="flex justify-between gap-3 text-[13px] font-medium tabular-nums" style={quiet}>
                    <span>{p.shares.toFixed(2)} shares · avg {formatPrice(p.avgPriceUsd)}{p.valueUsd !== null && p.shares > 0 && ` · now ${formatPrice(p.valueUsd / p.shares)}`}</span>
                    {by !== null && <span className="font-bold" style={{ color: colourOf(by) }}>{signed(by)}</span>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Scroll>
      <p className="flex-none pb-1.5 text-center text-[13px] font-medium" style={{ ...quiet, lineHeight: 1.45 }}>Each share pays $1 if its side wins. For now, you can sell positions in Jupiter&apos;s app.</p>
    </View>
  );
}
