// Where trading is allowed. Jupiter blocks these countries by IP address, but it only ever sees this server's address,
// so the rule is applied here: the visitor's IP is looked up in an offline database (GeoLite2, see README). Country
// headers are never read. In production, an unknown country means no trading. In development trading is always allowed.

import { BlockList, isIP } from "node:net";
import geoip from "geoip-country"; // loads its two data files once per process (serverExternalPackages in next.config.ts)
import { LOCATION, problem } from "./order-preview.ts";

const BLOCKED = new Set(["US", "KR"]);

// Private, loopback, link-local, shared, documentation, multicast and other addresses no visitor can come from.
// Two lists: BlockList would also test an IPv4 address against the IPv6 ranges.
const reserved = { 4: new BlockList(), 6: new BlockList() };
for (const range of [
  "0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16", "172.16.0.0/12", "192.0.0.0/24", "192.0.2.0/24",
  "192.168.0.0/16", "198.18.0.0/15", "198.51.100.0/24", "203.0.113.0/24", "224.0.0.0/3",
]) reserved[4].addSubnet(range.split("/")[0], Number(range.split("/")[1]));
for (const range of ["::/3", "4000::/2", "8000::/1", "2001:db8::/32"]) // public IPv6 is 2000::/3
  reserved[6].addSubnet(range.split("/")[0], Number(range.split("/")[1]), "ipv6");

function publicIp(value: string | null | undefined): string | null {
  const ip = (value ?? "").trim().replace(/^::ffff:(?=\d+\.)/i, ""); // an IPv4 address in IPv6 form
  const version = isIP(ip) as 0 | 4 | 6;
  return version && !reserved[version].check(ip, `ipv${version}`) ? ip : null;
}

export function whereIs(request: Request): { country: string; tradingAllowed: boolean } {
  let country = "unknown";
  try {
    const ip =
      publicIp(request.headers.get(process.env.CLIENT_IP_HEADER || "x-real-ip")) ??
      publicIp(request.headers.get("x-forwarded-for")?.split(",")[0]);
    country = (ip && geoip.lookup(ip)?.country) || "unknown";
  } catch (err) {
    console.error("[location]", (err as Error).message); // a malformed address: can't be placed
  }
  return { country, tradingAllowed: process.env.NODE_ENV !== "production" || (country !== "unknown" && !BLOCKED.has(country)) };
}

export const locationRefusal = (request: Request) => (whereIs(request).tradingAllowed ? null : problem("location", LOCATION));
