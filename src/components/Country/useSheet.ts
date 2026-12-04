"use client";

// The country panel on phones: a sheet with three stops (motionGroups: "Mobile sheet"). It is always as tall as at its top
// stop and slides up and down, so dragging only moves it. --down is how far it is pushed below the screen.
import { useCallback, useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import type { SheetStop } from "@/components/Planet/layout";

const STOPS: SheetStop[] = ["peek", "half", "full"];
const PEEK_PX = 178;
const HALF = 56.4; // % of the screen
const MOVE_MS = 360;
const FLICK = 0.5; // px per ms
const STALE_MS = 80; // a finger that rested this long before letting go didn't flick
const CLOSE_BELOW_PX = 80;
const PAST_FULL = 0.35;
const SLOP_PX = 4;

// --sheet-gap (globals.css) is the space above the sheet at its top stop, for the buttons there.
const DOWN: Record<SheetStop, string> = {
  peek: `calc(100dvh - var(--sheet-gap) - ${PEEK_PX}px - env(safe-area-inset-bottom))`,
  half: `calc(${100 - HALF}dvh - var(--sheet-gap))`,
  full: "0px",
};
/** How much of the sheet the content leaves free at the bottom. At its lowest stop, the content simply runs off the screen. */
const hiddenAt = (stop: SheetStop) => DOWN[stop === "peek" ? "half" : stop];

export function useSheet(panel: RefObject<HTMLElement | null>, stop: SheetStop, leaving: boolean, onStop: (s: SheetStop) => void, onClose: () => void) {
  const heightOf = (s: SheetStop) => ({ peek: PEEK_PX, half: (window.innerHeight * HALF) / 100, full: panel.current?.offsetHeight ?? 0 })[s];
  const down = leaving ? "100%" : DOWN[stop];
  // The content ends at the bottom of the screen. Going down, it only shortens once the sheet has arrived.
  const [room, setRoom] = useState<SheetStop>(stop);
  useEffect(() => {
    if (STOPS.indexOf(stop) >= STOPS.indexOf(room)) return setRoom(stop);
    const t = setTimeout(() => setRoom(stop), MOVE_MS);
    return () => clearTimeout(t);
  }, [stop, room]);

  const drag = useRef<{ y: number; base: number; h: number; lastY: number; lastT: number; v: number; moved: boolean; handle: boolean } | null>(null);
  // Dragging writes to the panel itself: rendering the whole list again would cost the first frames.
  const set = (name: "--down" | "--hidden", value: string) => panel.current?.style.setProperty(name, value);
  const go = useCallback((s: SheetStop) => {
    panel.current?.style.setProperty("--down", DOWN[s]); // also when it snaps back to where it was
    setTimeout(() => panel.current?.style.setProperty("--hidden", hiddenAt(s)), MOVE_MS);
    onStop(s);
  }, [panel, onStop]);
  const stepUp = () => go(stop === "peek" ? "half" : stop === "half" ? "full" : "half");

  const end = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    if (!d.moved) {
      if (e.type === "pointerup" && (d.handle || stop === "peek")) stepUp();
      return;
    }
    if (panel.current) delete panel.current.dataset.dragging;
    if (e.type === "pointercancel") return go(stop);
    if (d.h < PEEK_PX - CLOSE_BELOW_PX) return onClose();
    const v = performance.now() - d.lastT > STALE_MS ? 0 : d.v;
    const at = STOPS.indexOf(stop);
    const near = STOPS.reduce((best, s) => (Math.abs(heightOf(s) - d.h) < Math.abs(heightOf(best) - d.h) ? s : best));
    go(v < -FLICK ? STOPS[Math.min(2, at + 1)] : v > FLICK ? STOPS[Math.max(0, at - 1)] : near);
  };
  /** For the top of the panel: the handle and the country's name. Buttons inside keep working. */
  const grip = {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      const button = (e.target as HTMLElement).closest("button");
      const handle = button?.dataset.testid === "sheet-handle";
      if ((button && !handle) || !window.matchMedia("(max-width: 39.999rem)").matches) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = { y: e.clientY, base: heightOf(stop), h: heightOf(stop), lastY: e.clientY, lastT: performance.now(), v: 0, moved: false, handle };
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const d = drag.current;
      if (!d || (!d.moved && Math.abs(e.clientY - d.y) < SLOP_PX)) return;
      if (!d.moved) {
        d.moved = true;
        set("--hidden", "0px"); // the content shows down to wherever the sheet goes
        if (panel.current) panel.current.dataset.dragging = "true";
      }
      const now = performance.now();
      d.v = (e.clientY - d.lastY) / Math.max(1, now - d.lastT);
      d.lastY = e.clientY;
      d.lastT = now;
      const full = heightOf("full");
      const h = d.base - (e.clientY - d.y);
      d.h = h > full ? full + (h - full) * PAST_FULL : h;
      set("--down", `${full - d.h}px`);
    },
    onPointerUp: end,
    onPointerCancel: end,
  };
  const handle = {
    "aria-expanded": stop !== "peek",
    "aria-label": stop === "full" ? "Make the panel smaller" : "Make the panel taller",
    onClick: (e: { detail: number }) => { if (e.detail === 0) stepUp(); }, // the keyboard; fingers are handled above
  };
  return { down, hidden: hiddenAt(room), grip, handle };
}
