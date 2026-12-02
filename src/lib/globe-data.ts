// Types for public/globe.json (written by scripts/build-globe.ts) and small display helpers.
import type { MarkerCategory } from "@/theme";

export type GlobeMarket = { marketId: string; title: string; yesPriceUsd: number; noPriceUsd: number | null };
export type GlobeEvent = {
  eventId: string;
  title: string;
  category: string;
  volume24hUsd: number;
  closeTime: string | null;
  markets: GlobeMarket[];
};
export type GlobeCountry = {
  code: string;
  name: string;
  lat: number;
  lng: number;
  activeEvents: number;
  volume24hUsd: number;
  byCategory: Record<string, { events: number; volume24hUsd: number }>;
  topEvents: GlobeEvent[];
};
export type GlobeFile = {
  generatedAt: string;
  source: string;
  totals: { activeEvents: number; countries: number; volume24hUsd: number };
  categories: string[];
  countries: GlobeCountry[];
};

/** Data category -> marker category. finance counts as economics; tech, crypto, mentions (and anything unknown) as other. */
export function toMarkerCategory(category: string): MarkerCategory {
  switch (category) {
    case "politics":
    case "sports":
    case "weather":
    case "economics":
    case "culture":
    case "esports":
      return category;
    case "finance":
      return "economics";
    default:
      return "other"; // tech, crypto, mentions
  }
}

/** The country's largest marker category by 24h volume, after merging per toMarkerCategory. */
export function markerCategory(c: GlobeCountry): MarkerCategory {
  const vol = new Map<MarkerCategory, number>();
  for (const [cat, v] of Object.entries(c.byCategory)) {
    const m = toMarkerCategory(cat);
    vol.set(m, (vol.get(m) ?? 0) + v.volume24hUsd);
  }
  let best: MarkerCategory = "other";
  let bestVol = -1;
  for (const [cat, v] of vol) if (v > bestVol || (v === bestVol && cat < best)) { best = cat; bestVol = v; }
  return best;
}

export const CATEGORY_NAME: Record<MarkerCategory, string> = {
  politics: "Politics",
  sports: "Sports",
  weather: "Weather",
  economics: "Economics",
  culture: "Culture",
  esports: "Esports",
  other: "Other",
};

/** Design format: $10.6M, $2.06M, $5.0M, $480K, $812. */
export function formatVolume(usd: number): string {
  const v = usd / 1e6;
  if (v >= 1) return `$${Number.isInteger(Math.round(v * 100) / 10) ? v.toFixed(1) : v.toFixed(2)}M`;
  if (usd >= 1000) return `$${Math.round(usd / 1000)}K`;
  return `$${Math.round(usd)}`;
}
