"use client";

// Keeps the last value for a moment after it turns null, so what it shows can animate away.
import { useEffect, useState } from "react";

export function useLinger<T>(value: T | null, ms: number): T | null {
  const [kept, setKept] = useState(value);
  if (value !== null && value !== kept) setKept(value);
  useEffect(() => {
    if (value !== null) return;
    const t = setTimeout(() => setKept(null), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return value ?? kept;
}
