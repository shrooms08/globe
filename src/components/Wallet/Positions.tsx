"use client";

// "Your positions" in the wallet menu: open prediction positions, reloaded each time the menu opens and after a fill.
import { useEffect, useRef, useState } from "react";
import Skeleton from "@/components/Skeleton";
import { theme } from "@/theme";
import { isPlainYes } from "@/lib/outcomes";
import { formatDollars, formatPrice, type Position } from "@/lib/trade";
import type { PositionKey } from "./useWallet";

const LOOK_AGAIN_MS = 5_000;
const LOOKS = 5; // a new position takes a few seconds to appear

export default function Positions({ address, fills, show }: { address: string; fills: number; show: PositionKey | null }) {
  const [list, setList] = useState<Position[] | "failed" | null>(null);
  const [looks, setLooks] = useState(0);
  useEffect(() => {
    let live = true;
    fetch(`/api/positions/${address}`)
      .then((r) => (r.ok ? r.json() : "failed"), () => "failed" as const)
      .then((p) => { if (live) setList(p); });
    return () => { live = false; };
  }, [address, fills, looks]);

  // The position to highlight: look again for a while if it isn't listed yet, then bring it into view.
  const isShown = (p: Position) => show !== null && p.marketId === show.marketId && p.side === show.side;
  const found = Array.isArray(list) && list.some(isShown);
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (found) row.current?.scrollIntoView({ block: "nearest" });
    if (found || !show || looks >= LOOKS) return;
    const t = setTimeout(() => setLooks((n) => n + 1), LOOK_AGAIN_MS);
    return () => clearTimeout(t);
  }, [show, found, looks]);

  const quiet = { color: theme.text.inkQuiet };
  return (
    <section data-testid="positions" aria-label="Your positions" className="flex min-h-0 flex-col gap-2">
      <h2 className="text-lg font-bold" style={{ fontFamily: "var(--font-gabarito), sans-serif" }}>Your positions</h2>
      {list === null && <div role="status" aria-label="Loading your positions"><Skeleton className="h-[78px] rounded-[14px]" /></div>}
      {list === "failed" && <p className="text-sm font-medium" style={quiet}>We couldn&apos;t load your positions. Open this again in a moment.</p>}
      {Array.isArray(list) && (list.length === 0
        ? <p className="text-sm font-medium" style={quiet}>No open positions yet.</p>
        : (
          <ul className="fade-in flex max-h-[45dvh] flex-col gap-2 overflow-y-auto pb-1">
            {list.map((p) => (
              <li key={p.id} ref={isShown(p) ? row : undefined} data-testid={isShown(p) ? "position-shown" : undefined} className="flex items-center gap-3 rounded-[14px] px-3 py-2.5" style={{ background: isShown(p) ? theme.surface.info : theme.surface.card, border: `2px solid ${isShown(p) ? theme.text.link : theme.surface.hairline}` }}>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold">{p.market}</div>
                  <div className="text-[13px] font-semibold" style={{ color: p.side === "yes" ? theme.text.yes : theme.text.no }}>{p.side.toUpperCase()}{p.outcome && !isPlainYes(p.outcome) && ` · ${p.outcome}`}</div>
                  <div className="text-[13px] font-medium tabular-nums" style={quiet}>{p.shares.toFixed(2)} shares at {formatPrice(p.avgPriceUsd)}</div>
                </div>
                <div className="text-right text-sm font-extrabold tabular-nums">{p.valueUsd === null ? "Market closed" : formatDollars(p.valueUsd)}</div>
              </li>
            ))}
          </ul>
        ))}
      <p className="text-[13px] font-medium" style={{ ...quiet, visibility: list === null ? "hidden" : undefined }}>For now, you can sell positions in Jupiter&apos;s app.</p>
    </section>
  );
}
