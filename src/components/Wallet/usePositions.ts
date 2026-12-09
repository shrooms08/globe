"use client";

// Open prediction positions. Read when the wallet menu or "Your positions" opens, and again after a fill.
import { useEffect, useState } from "react";
import type { PositionsReply } from "@/lib/positions";
import type { Position } from "@/lib/trade";

const FRESH_MS = 15_000; // the list just read for the menu also serves the panel opened from it
let last: { key: string; at: number; list: Position[] } | null = null;

/** looks: a higher number reads it again now. */
export function usePositions(address: string, fills: number, looks = 0) {
  const key = `${address} ${fills}`;
  const kept = last?.key === key ? last : null;
  const [list, setList] = useState<Position[] | "failed" | null>(kept?.list ?? null);
  useEffect(() => {
    if (!looks && last?.key === key && Date.now() - last.at < FRESH_MS) return setList(last.list);
    let live = true;
    fetch(`/api/positions/${address}`)
      .then(async (r): Promise<Position[] | "failed"> => {
        if (!r.ok) return "failed";
        const body = (await r.json()) as PositionsReply | Position[];
        return Array.isArray(body) ? body : body.positions; // the list, which now comes with totals
      }, (): "failed" => "failed")
      .then((p) => {
        if (p !== "failed") last = { key, at: Date.now(), list: p };
        if (live) setList(p);
      });
    return () => { live = false; };
  }, [address, key, looks]);
  return list;
}
