// What a page is called and says about itself, on the server (page details, share images) and in the browser's tab.

import { formatCents, formatCount, withThe, type GlobeCountry } from "./globe-data.ts";
import { inPlayFirst, isPlainYes } from "./outcomes.ts";

export const HOME_TITLE = "Globe · Trade the world";
export const HOME_DESCRIPTION = "Spin the planet, tap a country and trade its live prediction markets.";
export const countryTitle = (c: GlobeCountry) => `${c.name} on Globe · ${formatCount(c.activeEvents)} live market${c.activeEvents === 1 ? "" : "s"}`;

/** The busiest event today and its leading outcome, as in the panel's first row. outcome: null on a plain yes-or-no market. */
export function topMarket(c: GlobeCountry) {
  const event = c.topEvents[0];
  const lead = event && inPlayFirst(event.markets)[0];
  return lead ? { event: event.title, outcome: isPlainYes(lead.title) ? null : lead.title, price: formatCents(lead.yesPriceUsd), volume24hUsd: event.volume24hUsd } : null;
}

export function countryDescription(c: GlobeCountry): string {
  const top = topMarket(c);
  return top ? `The top market in ${withThe(c.name)} right now: ${top.event.replace(/([^?!.])$/, "$1.")} ${top.outcome ?? "YES"} is at ${top.price}.` : HOME_DESCRIPTION;
}
