"use client";

// A wallet's positions, read when something shows them (the header pill, the wallet menu, the Your world panel) and again
// after a fill or when the player asks. Never on a timer. The server keeps each wallet's for a minute anyway.
import { useCallback, useEffect, useState } from "react";
import type { PositionsReply } from "@/lib/positions";

const FRESH_MS = 15_000; // what one part just read also serves the others
const got = new Map<string, { at: number; fills: number; reply: PositionsReply }>();
const reading = new Map<string, Promise<PositionsReply>>();

function read(source: string, fills: number): Promise<PositionsReply> {
  let p = reading.get(source);
  if (!p) {
    p = fetch(source)
      .then((r) => (r.ok ? (r.json() as Promise<PositionsReply>) : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((reply) => { got.set(source, { at: Date.now(), fills, reply }); return reply; })
      .finally(() => reading.delete(source));
    reading.set(source, p);
  }
  return p;
}

export type PositionsState = { reply: PositionsReply | null; loading: boolean; failed: boolean; reload: () => void };

/** source: /api/positions/<address>, or null for no wallet. fills: a new number reads again. */
export function usePositions(source: string | null, fills = 0): PositionsState {
  const kept = source ? got.get(source) : undefined;
  const [state, setState] = useState<{ source: string | null; reply: PositionsReply | null; failed: boolean }>({ source, reply: kept?.reply ?? null, failed: false });
  const [asks, setAsks] = useState(0);
  useEffect(() => {
    if (!source) return;
    const have = got.get(source);
    if (!asks && have && have.fills === fills && Date.now() - have.at < FRESH_MS) return setState({ source, reply: have.reply, failed: false });
    let live = true;
    setState((s) => ({ source, reply: s.source === source ? s.reply : null, failed: false }));
    read(source, fills).then(
      (reply) => live && setState({ source, reply, failed: false }),
      () => live && setState((s) => ({ ...s, source, failed: true })),
    );
    return () => { live = false; };
  }, [source, fills, asks]);
  const reload = useCallback(() => setAsks((n) => n + 1), []);
  const mine = state.source === source;
  return { reply: mine ? state.reply : null, loading: !!source && (!mine || (!state.reply && !state.failed)), failed: mine && state.failed, reload };
}
