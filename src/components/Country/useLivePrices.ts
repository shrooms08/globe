"use client";

// Live prices for the open country (or only for the event being traded): reads /api/live/<CODE> every 15 seconds, and
// every 2 seconds while the server is still fetching some of them. The expanded row's event comes with all its outcomes.
import { useEffect, useState } from "react";
import type { MarkerCategory } from "@/theme";
import type { LiveEvent, LivePrices } from "@/lib/globe-data";

const POLL_MS = 15_000;
const PENDING_MS = 2_000;

export function useLivePrices(code: string, filter: MarkerCategory | null, eventId: string | null, expanded: string | null, league: string | null = null) {
  const [prices, setPrices] = useState<ReadonlyMap<string, LiveEvent>>(new Map());
  useEffect(() => {
    let live = true;
    const query = new URLSearchParams(eventId ? { event: eventId } : { ...(filter && { category: filter }), ...(league && { league }), ...(expanded && { open: expanded }) });
    let timer: ReturnType<typeof setTimeout>;
    const read = async () => {
      let wait = POLL_MS;
      try {
        const res = await fetch(`/api/live/${code}?${query}`, { signal: AbortSignal.timeout(20_000) });
        if (res.ok) {
          const body = (await res.json()) as LivePrices;
          if (body.pending > 0) wait = PENDING_MS;
          if (live && body.events.length) setPrices((cur) => new Map([...cur, ...body.events.map((e) => [e.eventId, e] as const)]));
        }
      } catch {
        // keep the last prices; the next read tries again
      }
      if (live) timer = setTimeout(read, wait);
    };
    void read();
    return () => { live = false; clearTimeout(timer); };
  }, [code, filter, eventId, expanded, league]);
  return prices;
}
