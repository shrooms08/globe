"use client";

// The moment an order fills while its panel is open: what the planet celebrates, and a short buzz on phones.
import { useEffect, useRef, useState } from "react";
import type { OrderControl } from "./useOrder";

const BUZZ_MS = 18;
/** n: a new number is a new moment. */
export type FillMoment = { kind: "filled" | "partly"; n: number };

export function useFillMoment({ state, running, shown }: OrderControl): FillMoment | null {
  const [moment, setMoment] = useState<FillMoment | null>(null);
  const was = useRef(false);
  useEffect(() => {
    const followed = was.current;
    was.current = running && shown;
    if (!followed || state?.step !== "filled") return;
    setMoment((m) => ({ kind: state.partly ? "partly" : "filled", n: (m?.n ?? 0) + 1 }));
    if (!state.partly && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) navigator.vibrate?.(BUZZ_MS);
  }, [state, running, shown]);
  return moment;
}
