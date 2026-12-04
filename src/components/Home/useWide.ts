"use client";

// Wider than a phone (the same point as Tailwind's sm). For parts worth leaving out, not just hiding.
import { useSyncExternalStore } from "react";
import { MOBILE_BREAKPOINT } from "@/components/Planet/layout";

const query = `(min-width: ${MOBILE_BREAKPOINT}px)`;
const subscribe = (changed: () => void) => {
  const m = window.matchMedia(query);
  m.addEventListener("change", changed);
  return () => m.removeEventListener("change", changed);
};
export const useWide = () => useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
