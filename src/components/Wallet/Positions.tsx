"use client";

// "Your positions" in the wallet menu: open prediction positions, reloaded each time the menu opens and after a fill.
import { useEffect, useState } from "react";
import { theme } from "@/theme";
import { formatDollars, formatPrice, type Position } from "@/lib/trade";

export default function Positions({ address, fills }: { address: string; fills: number }) {
  const [list, setList] = useState<Position[] | "failed" | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/positions/${address}`)
      .then((r) => (r.ok ? r.json() : "failed"), () => "failed" as const)
      .then((p) => { if (live) setList(p); });
    return () => { live = false; };
  }, [address, fills]);

  const quiet = { color: theme.text.inkQuiet };
  return (
    <section data-testid="positions" aria-label="Your positions" className="flex min-h-0 flex-col gap-2">
      <h2 className="text-lg font-bold" style={{ fontFamily: "var(--font-gabarito), sans-serif" }}>Your positions</h2>
      {list === null && <p className="text-sm font-medium" style={quiet}>Loading…</p>}
      {list === "failed" && <p className="text-sm font-medium" style={quiet}>We couldn&apos;t load your positions. Open this again in a moment.</p>}
      {Array.isArray(list) && (list.length === 0
        ? <p className="text-sm font-medium" style={quiet}>No open positions yet.</p>
        : (
          <ul className="flex max-h-[45dvh] flex-col gap-2 overflow-y-auto pb-1">
            {list.map((p) => (
              <li key={p.id} className="flex items-center gap-3 rounded-[14px] px-3 py-2.5" style={{ background: theme.surface.card, border: `2px solid ${theme.surface.hairline}` }}>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold">{p.market}</div>
                  <div className="text-[13px] font-semibold" style={{ color: p.side === "yes" ? theme.text.yes : theme.text.no }}>{p.side.toUpperCase()} · {p.outcome}</div>
                  <div className="text-[13px] font-medium tabular-nums" style={quiet}>{p.shares.toFixed(2)} shares at {formatPrice(p.avgPriceUsd)}</div>
                </div>
                <div className="text-right text-sm font-extrabold tabular-nums">{p.valueUsd === null ? "Market closed" : formatDollars(p.valueUsd)}</div>
              </li>
            ))}
          </ul>
        ))}
      <p className="text-[13px] font-medium" style={quiet}>For now, you can sell positions in Jupiter&apos;s app.</p>
    </section>
  );
}
