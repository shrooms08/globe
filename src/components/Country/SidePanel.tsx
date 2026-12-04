"use client";

// The cream panel: right side on desktop, a sheet on phones. Its content (a country, a trade, your positions) is given to it.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { theme } from "@/theme";
import type { SheetStop } from "@/components/Planet/layout";
import { useSheet } from "./useSheet";

const PANEL_IN_MS = 900; // opening, rows included

export default function SidePanel({ label, testId, leaving, stop, onStop, onClose, children }: {
  label: string;
  testId: string;
  /** Closed, and on its way out. */
  leaving: boolean;
  /** Phones: how far the sheet is up. */
  stop: SheetStop;
  onStop: (s: SheetStop) => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const panel = useRef<HTMLElement>(null);
  const sheet = useSheet(panel, stop, leaving, onStop, onClose);
  const [settled, setSettled] = useState(false); // later lists don't wait for the panel to come in
  useEffect(() => {
    const t = setTimeout(() => setSettled(true), PANEL_IN_MS);
    return () => clearTimeout(t);
  }, []);
  const s = theme.surface;
  return (
    <aside
      ref={panel}
      data-testid={testId}
      data-leaving={leaving}
      data-settled={settled}
      inert={leaving}
      aria-label={label}
      className="panel pointer-events-auto fixed z-[4] flex flex-col p-5 sm:bottom-8 sm:right-6 sm:top-6 sm:w-[440px] sm:rounded-[28px] sm:p-7"
      style={{
        ["--down" as string]: sheet.down, ["--hidden" as string]: sheet.hidden, ["--shadow" as string]: s.panelShadow,
        background: s.panel, color: theme.text.ink, fontFamily: "var(--font-figtree), sans-serif",
      }}
      {...sheet.grip}
    >
      <button type="button" data-testid="sheet-handle" data-grip="" className="-mb-1 -mt-5 flex h-11 w-full flex-none cursor-grab touch-none items-center justify-center sm:hidden" {...sheet.handle}>
        <span className="h-[5px] w-11 rounded-full opacity-40" style={{ background: theme.text.inkQuiet }} />
      </button>
      {children}
    </aside>
  );
}
