"use client";

// The counter under "Mine": live events, 24h volume and countries where the wallet holds positions, each event
// counted once even when it belongs to two of them. Reads each country's event list once per data pull.
import { useEffect, useMemo, useState } from "react";
import type { CountryFile, GlobeFile, Totals } from "@/lib/globe-data";

const read = new Map<string, Promise<CountryFile | null>>(); // "pulledAt code" -> its events

export function useMineTotals(data: GlobeFile, codes: string[] | null): Totals | null {
  const live = useMemo(() => (codes ? data.countries.filter((c) => codes.includes(c.code) && c.activeEvents > 0) : []), [data, codes]);
  const [got, setGot] = useState<{ key: string; totals: Totals } | null>(null);
  const key = `${data.pulledAt} ${live.map((c) => c.code).join(",")}`;
  useEffect(() => {
    if (!live.length) return;
    let on = true;
    Promise.all(live.map((c) => {
      const k = `${data.pulledAt} ${c.code}`;
      if (!read.has(k)) read.set(k, fetch(`/api/countries/${c.code}`).then((r) => (r.ok ? r.json() : null), () => null));
      return read.get(k)!;
    })).then((files) => {
      if (!on) return;
      if (files.some((f) => !Array.isArray(f?.events))) {
        for (const c of live) read.delete(`${data.pulledAt} ${c.code}`); // try again next time
        return;
      }
      const events = new Map<string, number>();
      for (const f of files) for (const e of f!.events) events.set(e.eventId, e.volume24hUsd);
      setGot({ key, totals: { events: events.size, volume24hUsd: [...events.values()].reduce((n, v) => n + v, 0), countries: live.length } });
    });
    return () => { on = false; };
  }, [key, live, data.pulledAt]);
  if (!codes) return null;
  if (got?.key === key) return got.totals;
  // Until the lists are in: the countries' own numbers, which may count a shared event twice.
  return { events: live.reduce((n, c) => n + c.activeEvents, 0), volume24hUsd: live.reduce((n, c) => n + c.volume24hUsd, 0), countries: live.length };
}
