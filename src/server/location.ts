// Where trading is allowed. Jupiter blocks these countries by IP address, but it only ever sees this server's address,
// so the rule is applied here.
//
// COUNTRY_HEADER names the request header your host or proxy sets to the visitor's country (Cloudflare: cf-ipcountry).
// It has no default on purpose: a header nothing in front of the server overwrites can be faked by the visitor. In
// production, no readable country means no trading.

import { LOCATION, problem } from "./order-preview.ts";

const BLOCKED = new Set(["US", "KR"]);

export function locationRefusal(request: Request) {
  const name = process.env.COUNTRY_HEADER;
  const country = (name && request.headers.get(name)?.trim().toUpperCase()) || "";
  const known = /^[A-Z]{2}$/.test(country) && country !== "XX"; // XX: the proxy doesn't know either
  const allowed = known ? !BLOCKED.has(country) : process.env.NODE_ENV !== "production";
  return allowed ? null : problem("location", LOCATION);
}
