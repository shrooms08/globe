"use client";

// Where the visitor is (screens D1, M1). It flies there; where trading isn't allowed it explains that instead.
import { useEffect, useRef, useState } from "react";
import { theme } from "@/theme";
import { formatCount, withThe } from "@/lib/globe-data";
import { BROWSING_ONLY } from "@/lib/trade";

const PIN = "M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7z M12 6.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z";
const NEXT = "M9.5 6l6 6-6 6-1.5-1.5 4.5-4.5-4.5-4.5z";
const INFO = "M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20z M11 10h2v7h-2z M11 6.5h2v2h-2z";

export default function YouAreIn({ name, events, canTrade, onGo }: { name: string; events: number; canTrade: boolean; onGo: () => void }) {
  const [note, setNote] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!note) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setNote(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [note]);
  const s = theme.surface;
  const t = theme.text;
  return (
    <div
      ref={box}
      className="absolute inset-x-0 top-[calc(env(safe-area-inset-top)+111px)] z-[4] flex flex-col items-center sm:inset-x-auto sm:left-9 sm:top-[95px] sm:items-start"
      style={{ fontFamily: "var(--font-figtree), sans-serif" }}
      onKeyDown={(e) => { if (note && e.key === "Escape") { e.stopPropagation(); setNote(false); } }}
    >
      {/* Text only on phones, a pill elsewhere. */}
      <button
        type="button"
        data-testid="you-are-here"
        aria-expanded={canTrade ? undefined : note}
        onClick={() => (canTrade ? onGo() : setNote(!note))}
        className="here enter flex h-11 max-w-[calc(100vw-32px)] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[13px] font-semibold sm:h-9 sm:max-w-none sm:gap-2 sm:border-[1.5px] sm:bg-[var(--pill)] sm:pl-2.5 sm:pr-3.5 sm:text-sm"
        style={{ ["--wait" as string]: "800ms", ["--pill" as string]: canTrade ? s.chip : s.chipQuiet, ["--hover-line" as string]: s.counterSeparator, borderColor: s.chipBorder, color: t.onDark }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" className="size-3.5 flex-none sm:size-4"><path d={PIN} fill={theme.category.economics} fillRule="evenodd" /></svg>
        <span className="truncate">You are in <b className="font-semibold sm:font-extrabold">{withThe(name)}</b></span>
        <span className="size-[3px] flex-none rounded-full sm:size-1" style={{ background: s.counterSeparator }} />
        {canTrade ? <span>{formatCount(events)} live market{events === 1 ? "" : "s"}</span> : <span style={{ color: t.onDarkQuiet }}>browsing only</span>}
        <svg viewBox="0 0 24 24" aria-hidden="true" className={`size-4 flex-none ${canTrade ? "hidden sm:block" : ""}`}><path d={canTrade ? NEXT : INFO} fill={t.onDarkQuiet} fillRule="evenodd" /></svg>
      </button>
      {note && (
        <div role="status" data-testid="browsing-note" className="fade-in relative mt-1.5 w-[min(330px,calc(100vw-32px))] rounded-[18px] px-4 py-3.5" style={{ background: s.panel, color: t.ink, boxShadow: `0 4px 0 ${s.panelShadow}` }}>
          <span className="absolute -top-1.5 left-1/2 size-3.5 -translate-x-1/2 rotate-45 rounded-[3px] sm:left-7 sm:translate-x-0" style={{ background: s.panel }} />
          <span className="relative block" style={{ font: "800 16px/1.2 var(--font-gabarito), sans-serif" }}>Browsing only</span>
          <span className="relative mt-1 block text-[13px] font-medium" style={{ lineHeight: 1.45, color: t.inkQuiet }}>{BROWSING_ONLY}</span>
        </div>
      )}
    </div>
  );
}
