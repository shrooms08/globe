// Types for public/globe.json (written by scripts/build-globe.ts) and small display helpers.
import type { MarkerCategory } from "@/theme";

export type GlobeMarket = {
  marketId: string;
  title: string;
  yesPriceUsd: number;
  noPriceUsd: number | null;
  /** Can't be told apart from another outcome of the same event, so it can't be bought here. */
  unclear?: true;
  /** Wins the match, in a sports or esports match. */
  winner?: true;
};
export type GlobeEvent = {
  eventId: string;
  /** Sports and esports: Jupiter's league code (subcategory), such as "nba" or "epl". See src/lib/leagues.ts. */
  league?: string;
  title: string;
  category: string;
  volume24hUsd: number;
  closeTime: string | null;
  /** When these prices were fetched from Jupiter (ISO). */
  fetchedAt: string;
  /** Number of open markets with a YES price. */
  openMarkets: number;
  /** Open markets, highest YES price first: all of them in countries/<CODE>.json. globe.json has 3, in-play ones first. */
  markets: GlobeMarket[];
};
export type GlobeCountry = {
  code: string;
  name: string;
  lat: number;
  lng: number;
  /** ISO 3166-1 numeric code; matches world-atlas feature ids. Null when there is no map shape (EU). */
  ccn3: string | null;
  activeEvents: number;
  volume24hUsd: number;
  byCategory: Record<string, { events: number; volume24hUsd: number }>;
  /** Sports events by league code. Missing in data made before leagues were kept. */
  byLeague?: Record<string, { events: number; volume24hUsd: number }>;
  topEvents: GlobeEvent[];
};
/** One outcome whose YES price moved. Prices in dollars; points are cents. */
export type Mover = {
  code: string;
  name: string;
  eventId: string;
  eventTitle: string;
  marketId: string;
  outcomeTitle: string;
  priceThen: number;
  /** At the refresh before this one; null when it had no reliable price. */
  priceBefore: number | null;
  priceNow: number;
  points: number;
};
/** The biggest movers, largest first, at most one per country. windowMinutes: how far back the prices go. */
export type Movers = { windowMinutes: number; byCategory: Record<MarkerCategory | "all", Mover[]> };

export type GlobeFile = {
  generatedAt: string;
  /** When the pull behind this data finished (ISO). */
  pulledAt: string;
  source: string;
  totals: {
    activeEvents: number;
    countries: number;
    volume24hUsd: number;
    /** Data categories, each event counted once. */
    byCategory: Record<string, { events: number; volume24hUsd: number }>;
    /** Sports leagues, each event counted once. */
    byLeague?: Record<string, { events: number; volume24hUsd: number }>;
  };
  categories: string[];
  countries: GlobeCountry[];
  /** Set by the live server only. */
  movers?: Movers;
};

/** public/countries/<CODE>.json: every active event of one country, all open markets, by 24h volume. */
export type CountryFile = {
  generatedAt: string;
  pulledAt: string;
  code: string;
  name: string;
  activeEvents: number;
  volume24hUsd: number;
  events: GlobeEvent[];
};

/** GET /api/live/[code]: current prices. `pending` events are being fetched right now. */
export type LiveEvent = Pick<GlobeEvent, "eventId" | "fetchedAt" | "openMarkets" | "markets">;
export type LivePrices = { code: string; category: MarkerCategory | null; pending: number; events: LiveEvent[] };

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

export type Totals = { events: number; volume24hUsd: number; countries: number };

/** Counter totals for All (null) or one marker category. Events and volume count each event once. */
export function totalsFor(data: GlobeFile, category: MarkerCategory | null): Totals {
  if (!category) return { events: data.totals.activeEvents, volume24hUsd: data.totals.volume24hUsd, countries: data.totals.countries };
  let events = 0;
  let volume24hUsd = 0;
  for (const [cat, v] of Object.entries(data.totals.byCategory))
    if (toMarkerCategory(cat) === category) { events += v.events; volume24hUsd += v.volume24hUsd; }
  const countries = data.countries.filter((c) =>
    Object.entries(c.byCategory).some(([cat, v]) => toMarkerCategory(cat) === category && v.events > 0),
  ).length;
  return { events, volume24hUsd, countries };
}

/** A country's merged marker-category numbers. */
export function countryCategories(c: GlobeCountry): Partial<Record<MarkerCategory, { events: number; volume24hUsd: number }>> {
  const out: Partial<Record<MarkerCategory, { events: number; volume24hUsd: number }>> = {};
  for (const [cat, v] of Object.entries(c.byCategory)) {
    const k = toMarkerCategory(cat);
    const b = out[k] ?? (out[k] = { events: 0, volume24hUsd: 0 });
    b.events += v.events;
    b.volume24hUsd += v.volume24hUsd;
  }
  return out;
}

export type CountryStats = { events: number; volume24hUsd: number; rank: number | null; mostly: MarkerCategory };

/** Panel header numbers for a country under a filter (and perhaps a league). Rank is by 24h volume among countries with events. */
export function countryStats(data: GlobeFile, code: string, filter: MarkerCategory | null, league: string | null = null): CountryStats {
  const c = data.countries.find((x) => x.code === code)!;
  const none = { events: 0, volume24hUsd: 0 };
  const pick = (x: GlobeCountry) =>
    league ? x.byLeague?.[league] ?? none : filter ? countryCategories(x)[filter] ?? none : { events: x.activeEvents, volume24hUsd: x.volume24hUsd };
  const mine = pick(c);
  let rank: number | null = null;
  if (mine.events > 0) {
    const ranked = data.countries
      .map((x) => ({ code: x.code, ...pick(x) }))
      .filter((x) => x.events > 0)
      .sort((a, b) => b.volume24hUsd - a.volume24hUsd || a.code.localeCompare(b.code));
    rank = ranked.findIndex((x) => x.code === code) + 1;
  }
  return { events: mine.events, volume24hUsd: mine.volume24hUsd, rank, mostly: filter ?? markerCategory(c) };
}

/** "the United States", "the Netherlands", but "Nigeria". */
export const withThe = (name: string) => (/^(United|European|Netherlands|Philippines|Bahamas|Maldives|Gambia|Dominican Rep|Central African|Republic)|Islands$/.test(name) ? `the ${name}` : name);

/** 1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st ... */
export function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
  return `${n}${s}`;
}

/** Price in cents: 0.34 -> "34¢"; below half a cent "<1¢"; above 99.5 cents ">99¢". */
export function formatCents(usd: number | null): string {
  if (usd == null) return "–";
  const c = Math.round(usd * 100);
  if (c < 1) return "<1¢";
  if (c > 99) return ">99¢";
  return `${c}¢`;
}

/** Great-circle distance in km. */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const r = Math.PI / 180;
  const x = Math.sin(a.lat * r) * Math.sin(b.lat * r) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.cos((a.lng - b.lng) * r);
  return Math.acos(Math.min(1, Math.max(-1, x))) * 6371;
}

export const isMarkerCategory = (s: string): s is MarkerCategory => Object.hasOwn(CATEGORY_NAME, s);

/** Counter format: $24.7M, $480K, $812. */
export function formatCompactUsd(usd: number): string {
  if (usd >= 1e6) return `$${(usd / 1e6).toFixed(1)}M`;
  if (usd >= 1e3) return `$${Math.round(usd / 1e3)}K`;
  return `$${Math.round(usd)}`;
}

export const formatCount = (n: number) => n.toLocaleString("en-US");

/** Design format: $10.6M, $2.06M, $5.0M, $480K, $812. */
export function formatVolume(usd: number): string {
  const v = usd / 1e6;
  if (v >= 1) return `$${Number.isInteger(Math.round(v * 100) / 10) ? v.toFixed(1) : v.toFixed(2)}M`;
  if (usd >= 1000) return `$${Math.round(usd / 1000)}K`;
  return `$${Math.round(usd)}`;
}
