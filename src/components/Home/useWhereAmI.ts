"use client";

// The visitor's country and whether they can trade, asked once. Null until known (or if it can't be read).
import { useEffect, useState } from "react";

export type WhereAmI = { country: string; tradingAllowed: boolean };

export function useWhereAmI(): WhereAmI | null {
  const [where, setWhere] = useState<WhereAmI | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/whereami")
      .then((r) => (r.ok ? r.json() : null))
      .then((w) => { if (live && w) setWhere(w); })
      .catch(() => {});
    return () => { live = false; };
  }, []);
  return where;
}
