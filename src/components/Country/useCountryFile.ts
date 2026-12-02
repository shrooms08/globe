"use client";

// Loads /countries/<CODE>.json on demand (See all, or a category filter while a country is open). Cached.
import { useEffect, useState } from "react";
import type { CountryFile } from "@/lib/globe-data";

const cache = new Map<string, Promise<CountryFile>>();

export function loadCountryFile(code: string): Promise<CountryFile> {
  let p = cache.get(code);
  if (!p) {
    p = fetch(`/countries/${code}.json`).then((res) => {
      if (!res.ok) throw new Error(`GET /countries/${code}.json failed: HTTP ${res.status}`);
      return res.json() as Promise<CountryFile>;
    });
    p.catch(() => cache.delete(code));
    cache.set(code, p);
  }
  return p;
}

export function useCountryFile(code: string, needed: boolean) {
  const [state, setState] = useState<{ code: string; file: CountryFile | null; error: string | null }>({ code, file: null, error: null });
  useEffect(() => {
    if (!needed) return;
    let live = true;
    loadCountryFile(code)
      .then((file) => live && setState({ code, file, error: null }))
      .catch((err) => {
        console.error(err);
        if (live) setState({ code, file: null, error: String(err.message ?? err) });
      });
    return () => { live = false; };
  }, [code, needed]);
  return state.code === code ? state : { code, file: null, error: null };
}
