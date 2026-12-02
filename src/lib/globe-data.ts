// Types for public/globe.json (written by scripts/build-globe.ts) and small display helpers.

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

/** $1.04M, $596.8K, $812 */
export function formatUsd(n: number): string {
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${Math.round(n)}`;
}

/** The category with the largest 24h volume for a country. */
export function topCategory(c: GlobeCountry): string {
  let best = "";
  let bestVol = -1;
  for (const [cat, v] of Object.entries(c.byCategory)) {
    if (v.volume24hUsd > bestVol || (v.volume24hUsd === bestVol && cat < best)) {
      best = cat;
      bestVol = v.volume24hUsd;
    }
  }
  return best;
}
