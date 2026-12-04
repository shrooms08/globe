"use client";

// The address and the tab's title follow the open country, without a reload, and Back and Forward follow the address.
import { useEffect, useRef } from "react";

const codeAt = (path: string) => /^\/country\/([a-z]{2})\/?$/i.exec(path)?.[1].toUpperCase() ?? null;

/** waiting: a country link hasn't opened yet, so the address is right as it is. */
export function useAddress(selected: string | null, title: string, waiting: boolean, onMove: (code: string | null) => void) {
  const first = useRef(true);
  useEffect(() => {
    if (waiting) return;
    // A moment later, when the router has taken over the history API.
    const t = setTimeout(() => {
      const path = selected ? `/country/${selected}` : "/";
      if (codeAt(window.location.pathname) !== selected) window.history[first.current ? "replaceState" : "pushState"](null, "", path);
      else if (first.current && !selected && window.location.pathname !== "/") window.history.replaceState(null, "", path); // a link that led nowhere
      first.current = false;
      document.title = title;
    });
    return () => clearTimeout(t);
  }, [selected, title, waiting]);
  useEffect(() => {
    const moved = () => onMove(codeAt(window.location.pathname));
    window.addEventListener("popstate", moved);
    return () => window.removeEventListener("popstate", moved);
  }, [onMove]);
}
