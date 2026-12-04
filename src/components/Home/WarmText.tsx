"use client";

// The first time a text style is used, the browser takes a few ms to set it up. All of the country panel's at once made a long
// frame in the middle of the first flight, so they are used once, unseen, while the page has nothing else to do.
import { useEffect, useState } from "react";

const AFTER_MS = 2500; // once the planet and its markers have come in
const DISPLAY = ["800 32px", "800 26px", "800 23px", "800 20px", "800 18px", "700 18px", "800 11px", "800 10px"];
const TEXT = ["700 15px", "600 14px", "700 13px", "600 13px", "500 13px", "500 12px", "700 11px"];

export default function WarmText() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setOn(true), AFTER_MS);
    return () => clearTimeout(t);
  }, []);
  if (!on) return null;
  const font = (family: string) => (size: string) => <span key={size} style={{ font: `${size} var(--font-${family}), sans-serif` }}>France mostly $0123456789¢ · </span>;
  return <div aria-hidden="true" data-testid="warm-text" className="invisible absolute size-0 overflow-hidden whitespace-nowrap">{DISPLAY.map(font("gabarito"))}{TEXT.map(font("figtree"))}</div>;
}
