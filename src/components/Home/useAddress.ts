"use client";

// The address and the tab's title follow the open country (and a chosen sports league), without a reload, and Back
// and Forward follow the address. A league is ?league=nba on the home or a country address.
import { useEffect, useRef } from "react";

const codeAt = (path: string) => /^\/country\/([a-z]{2})\/?$/i.exec(path)?.[1].toUpperCase() ?? null;
const leagueAt = (search: string) => new URLSearchParams(search).get("league");

/** waiting: a country link hasn't opened yet, so the address is right as it is. */
export function useAddress(
  selected: string | null, title: string, waiting: boolean, onMove: (code: string | null) => void,
  league: string | null = null, onLeague: (league: string | null) => void = () => {},
) {
  const first = useRef(true);
  useEffect(() => {
    if (waiting) return;
    // A moment later, when the router has taken over the history API.
    const t = setTimeout(() => {
      const path = (selected ? `/country/${selected}` : "/") + (league ? `?league=${encodeURIComponent(league)}` : "");
      const { pathname, search } = window.location;
      if (codeAt(pathname) !== selected) window.history[first.current ? "replaceState" : "pushState"](null, "", path);
      else if (first.current && !selected && pathname !== "/") window.history.replaceState(null, "", path); // a link that led nowhere
      else if (leagueAt(search) !== league && !(first.current && !league)) window.history.replaceState(null, "", path); // a league changes the address, not the history
      first.current = false;
      document.title = title;
    });
    return () => clearTimeout(t);
  }, [selected, title, waiting, league]);
  useEffect(() => {
    const moved = () => {
      onMove(codeAt(window.location.pathname));
      onLeague(leagueAt(window.location.search));
    };
    window.addEventListener("popstate", moved);
    return () => window.removeEventListener("popstate", moved);
  }, [onMove, onLeague]);
}
