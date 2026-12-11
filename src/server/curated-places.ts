// Curated placements: marquee events the tagger can't place, put on a country by hand. Used only when an event would
// otherwise have no country, never to change one the tagger found. Matched by Jupiter event id only, never by title.
// An id that no longer appears in Jupiter's data simply matches nothing.

export type CuratedPlace = {
  eventId: string;
  /** The event's title when added, for whoever reads this file. Not used for matching. */
  title: string;
  /** One or two country codes, the first one primary. */
  countries: string[];
  reason: string;
};

export const CURATED_PLACES: CuratedPlace[] = [
  {
    eventId: "POLY-1236189",
    title: "Zuffa Boxing Special Event: Fury vs. Joshua (Heavyweight, Main)",
    countries: ["GB"],
    reason: "British fighters, held in Cardiff",
  },
];
