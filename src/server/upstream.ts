// Local development only. With GLOBE_UPSTREAM set to the deployed site, map data and live prices are read from that site's
// own routes, so a local server doesn't compete with production for the Jupiter rate limit. Wallet, order and position
// routes still run here and call Jupiter when a person uses them.

export const UPSTREAM = (process.env.GLOBE_UPSTREAM ?? "").trim().replace(/\/+$/, "");

/** One of the upstream site's JSON routes. Null: not found there. */
export async function readUpstream<T>(path: string): Promise<T | null> {
  const res = await fetch(UPSTREAM + path, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
}
