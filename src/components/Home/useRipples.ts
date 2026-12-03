"use client";

// Countries whose top mover changed by 5 points or more since the data this page held before: their markers ripple once.
import { useEffect, useRef, useState } from "react";
import type { GlobeFile, Movers } from "@/lib/globe-data";

const MIN_CHANGE = 0.05;
const MAX_RIPPLES = 5;

export function useRipples(data: GlobeFile, group: keyof Movers["byCategory"]): string[] {
  const [codes, setCodes] = useState<string[]>([]);
  const held = useRef(data);
  useEffect(() => {
    const before = held.current;
    if (before === data) return;
    held.current = data;
    const known = new Map(Object.values(before.movers?.byCategory ?? {}).flat().map((m) => [m.marketId, m.priceNow]));
    const moved = (data.movers?.byCategory[group] ?? []).filter((m) => {
      // A mover that is new to the list wasn't in the old data: the server says what it cost one refresh ago.
      const was = known.get(m.marketId) ?? m.priceBefore;
      return was !== null && Math.abs(m.priceNow - was) >= MIN_CHANGE - 1e-9;
    });
    setCodes(moved.slice(0, MAX_RIPPLES).map((m) => m.code)); // a new list each time, so the same country can ripple again
  }, [data, group]);
  return codes;
}
