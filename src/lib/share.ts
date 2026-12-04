// What a page is called and says about itself, on the server (page details, share images) and in the browser's tab.

import { formatCents, formatCount, withThe, type GlobeCountry } from "./globe-data.ts";
import { leader } from "./outcomes.ts";

export const HOME_TITLE = "Globe · Trade the world";
export const HOME_DESCRIPTION = "Spin the planet, tap a country and trade its live prediction markets.";
export const countryTitle = (c: GlobeCountry) => `${c.name} on Globe · ${formatCount(c.activeEvents)} live market${c.activeEvents === 1 ? "" : "s"}`;

/** The busiest event today and the outcome that speaks for it, as in the panel's first row. label: null when it is the only one. */
export function topMarket(c: GlobeCountry) {
  const event = c.topEvents[0];
  const lead = event && leader(event);
  return lead ? { event: event.title, label: lead.label, price: formatCents(lead.market.yesPriceUsd), volume24hUsd: event.volume24hUsd } : null;
}

export function countryDescription(c: GlobeCountry): string {
  const top = topMarket(c);
  return top ? `The top market in ${withThe(c.name)} right now: ${top.event.replace(/([^?!.])$/, "$1.")} ${top.label ? `${top.label} at` : "YES is at"} ${top.price}.` : HOME_DESCRIPTION;
}
