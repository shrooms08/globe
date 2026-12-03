"use client";

// A country's full event list from /api/countries/<CODE>, loaded on demand (See all, or a category filter while a
// country is open) and again when newer data arrives. The old list stays up while the new one loads.
import { useEffect, useState } from "react";
import type { CountryFile } from "@/lib/globe-data";

export function useCountryFile(code: string, needed: boolean, pulledAt: string) {
  const [state, setState] = useState<{ code: string; file: CountryFile | null; error: string | null }>({ code, file: null, error: null });
  useEffect(() => {
    if (!needed) return;
    let live = true;
    fetch(`/api/countries/${code}`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<CountryFile>;
      })
      .then((file) => live && setState({ code, file, error: null }))
      .catch((err) => live && setState((cur) => (cur.code === code && cur.file ? cur : { code, file: null, error: String(err.message ?? err) })));
    return () => { live = false; };
  }, [code, needed, pulledAt]);
  return state.code === code ? state : { code, file: null, error: null };
}
