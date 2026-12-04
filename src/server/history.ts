// YES prices of the last 24 hours, for "What moved": one point per 10 minutes, kept in memory and in DATA_DIR.
// Jupiter sends no price change or earlier price, so this is built from the refreshes themselves.

import { readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { dataDir } from "./store.ts";

const DAY_MS = 24 * 60 * 60_000;
const POINT_MS = 10 * 60_000;

// Each outcome has a slot: its place in every point's price list. A price is in tenths of a cent plus 1; 0 is none.
type Point = { at: number; prices: Uint16Array };
type History = { slots: Map<string, number>; seenAt: number[]; free: number[]; points: Point[] };
const shared = globalThis as typeof globalThis & { __priceHistory?: History };
const file = () => path.join(/*turbopackIgnore: true*/ dataDir(), "history.bin");

/** The saved history, read once. A missing or damaged file means starting over. */
export async function loadHistory(): Promise<void> {
  if (shared.__priceHistory) return;
  const h: History = { slots: new Map(), seenAt: [], free: [], points: [] };
  try {
    const raw = await readFile(/*turbopackIgnore: true*/ file());
    const start = 4 + raw.readUInt32LE(0);
    const head = JSON.parse(raw.toString("utf8", 4, start)) as { ids: (string | null)[]; seenAt: number[]; points: [number, number][] };
    let offset = start;
    for (const [at, length] of head.points) {
      const prices = new Uint16Array(length);
      Buffer.from(prices.buffer).set(raw.subarray(offset, (offset += length * 2)));
      if (Date.now() - at <= DAY_MS) h.points.push({ at, prices });
    }
    h.seenAt = head.seenAt;
    head.ids.forEach((id, slot) => (id === null ? h.free.push(slot) : h.slots.set(id, slot)));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") console.error("[history] starting over:", (err as Error).message);
    Object.assign(h, { slots: new Map(), seenAt: [], free: [], points: [] });
  }
  shared.__priceHistory = h;
}

/** For /api/health. */
export function historyStatus(now: number) {
  const points = shared.__priceHistory?.points.filter((p) => now - p.at <= DAY_MS) ?? [];
  return { points: points.length, windowMinutes: points.length ? Math.round((now - points[0].at) / 60_000) : 0 };
}

/** How far back the prices go from `now`, up to 24 hours, with each outcome's first and latest price in that time. */
export function pastPrices(now: number) {
  const h = shared.__priceHistory!;
  const points = h.points.filter((p) => now - p.at <= DAY_MS && p.at < now);
  const price = (p: Point | undefined, id: string) => {
    const stored = p?.prices[h.slots.get(id) ?? -1];
    return stored ? (stored - 1) / 1000 : null;
  };
  return {
    windowMinutes: points.length ? Math.round((now - points[0].at) / 60_000) : 0,
    first: (id: string) => {
      for (const p of points) {
        const found = price(p, id);
        if (found !== null) return found;
      }
      return null;
    },
    latest: (id: string) => price(points.at(-1), id),
  };
}

/** Add the prices of a finished refresh, at most one point per 10 minutes, and save. */
export async function recordPrices(now: number, prices: Map<string, number>): Promise<void> {
  const h = shared.__priceHistory!;
  h.points = h.points.filter((p) => now - p.at <= DAY_MS);
  if (h.points.length && now - h.points.at(-1)!.at < POINT_MS) return;
  // An outcome not seen for a day is in no point any more, so its slot can be used again.
  for (const [id, slot] of h.slots) if (now - h.seenAt[slot] > DAY_MS) { h.slots.delete(id); h.free.push(slot); }
  for (const id of prices.keys()) {
    let slot = h.slots.get(id);
    if (slot === undefined) h.slots.set(id, (slot = h.free.pop() ?? h.seenAt.length));
    h.seenAt[slot] = now;
  }
  const point = { at: now, prices: new Uint16Array(h.seenAt.length) };
  for (const [id, usd] of prices) point.prices[h.slots.get(id)!] = Math.round(usd * 1000) + 1;
  h.points.push(point);

  const ids: (string | null)[] = Array(h.seenAt.length).fill(null);
  for (const [id, slot] of h.slots) ids[slot] = id;
  const head = Buffer.from(JSON.stringify({ ids, seenAt: h.seenAt, points: h.points.map((p) => [p.at, p.prices.length]) }));
  const size = Buffer.alloc(4);
  size.writeUInt32LE(head.length);
  await writeFile(/*turbopackIgnore: true*/ `${file()}.tmp`, [size, head, ...h.points.map((p) => Buffer.from(p.prices.buffer))]);
  await rename(/*turbopackIgnore: true*/ `${file()}.tmp`, file());
}
