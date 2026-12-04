// Pieces every view in the side panel shares.
import type { ReactNode } from "react";
import { theme } from "@/theme";

const CLOSE = "M6.4 5L12 10.6 17.6 5 19 6.4 13.4 12 19 17.6 17.6 19 12 13.4 6.4 19 5 17.6 10.6 12 5 6.4z";
const BACK = "M14.5 6l-6 6 6 6 1.5-1.5-4.5-4.5 4.5-4.5z";

/** One view in the panel. It comes in from the right, or from the left when going back (motionGroups: "Trade flow"). */
export function View({ from, testId, onEscape, children }: { from: "right" | "left" | null; testId?: string; onEscape?: () => void; children: ReactNode }) {
  return (
    <div
      data-testid={testId}
      className={`flex min-h-0 flex-1 flex-col gap-4 ${from ? "push" : ""}`}
      style={{ ["--from" as string]: from === "left" ? "-24px" : "24px" }}
      onKeyDown={onEscape && ((e) => { if (e.key === "Escape") { e.stopPropagation(); onEscape(); } })}
    >
      {children}
    </div>
  );
}

/** The part of a view that scrolls, above buttons that stay in reach. */
export const Scroll = ({ className = "gap-3 sm:gap-4", children }: { className?: string; children: ReactNode }) => (
  <div className={`-mx-1 flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden px-1 pb-2 ${className}`}>{children}</div>
);

export function CloseButton({ onClick, testId }: { onClick: () => void; testId?: string }) {
  return (
    <button type="button" aria-label="Close" data-testid={testId} onClick={onClick} className="squish grid size-11 flex-none cursor-pointer place-items-center rounded-full" style={{ background: theme.surface.softButton }}>
      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d={CLOSE} fill={theme.text.ink} /></svg>
    </button>
  );
}

/** 40 px high as drawn, 44 px for the finger. */
export function BackButton({ onClick, testId, children }: { onClick: () => void; testId: string; children: ReactNode }) {
  return (
    <button type="button" data-testid={testId} onClick={onClick} className="squish relative flex h-10 min-w-0 cursor-pointer items-center gap-1 rounded-full pl-2 pr-4 text-[15px] font-bold before:absolute before:inset-x-0 before:-inset-y-0.5" style={{ background: theme.surface.softButton }}>
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d={BACK} fill={theme.text.ink} /></svg>
      <span className="truncate">{children}</span>
    </button>
  );
}

export function StatCard({ value, label, colour, testId }: { value: string; label: string; colour?: string; testId?: string }) {
  const s = theme.surface;
  return (
    <div style={{ padding: "14px 16px", background: s.card, border: `2px solid ${s.hairline}`, borderRadius: 18 }}>
      <div data-testid={testId} style={{ font: "800 26px/1 var(--font-gabarito), sans-serif", color: colour }}>{value}</div>
      <div style={{ marginTop: 6, font: "500 13px var(--font-figtree), sans-serif", color: theme.text.inkQuiet }}>{label}</div>
    </div>
  );
}

/** A white card of label and value lines. */
export const Lines = ({ children, dim }: { children: ReactNode; dim?: boolean }) => (
  <div className="flex-none rounded-[18px] px-4 py-1.5 text-sm font-medium tabular-nums" style={{ background: theme.surface.card, border: `2px solid ${theme.surface.hairline}`, opacity: dim ? 0.5 : 1 }}>{children}</div>
);
export function Line({ label, value, strong, rule, colour }: { label: string; value: ReactNode; strong?: boolean; /** A line above it. */ rule?: boolean; colour?: string }) {
  return (
    <div className={`flex justify-between gap-4 ${rule ? "mt-1 pb-1.5 pt-2" : "py-1.5"}`} style={rule ? { borderTop: `1.5px solid ${theme.surface.hairline}` } : undefined}>
      <span className={strong ? "font-bold" : ""} style={strong ? undefined : { color: theme.text.inkQuiet }}>{label}</span>
      <span className={`text-right ${strong ? "font-extrabold" : "font-bold"}`} style={{ color: colour }}>{value}</span>
    </div>
  );
}
