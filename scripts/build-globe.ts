// Builds data/globe.json, public/globe.json and public/countries/<CODE>.json from the saved Jupiter pull.
// Inputs (read only): data/jupiter-events.json, data/jupiter-tagged.json. No network calls.
// The selection and aggregation rules live in src/server/globe-builder.ts, shared with the live server.
// The public/ files are the seed the live server starts from when it has no saved data yet.

import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import { buildSnapshot, toGlobeEvent, type GEvent } from "../src/server/globe-builder.ts";
import { isMultiLegJupiter } from "../src/server/tagging.ts";
import { mulberry32, readJupiter, sample } from "./coverage.ts";

const EVENTS_FILE = "data/jupiter-events.json";
const TAGGED_FILE = "data/jupiter-tagged.json";
const OUT = "data/globe.json";
const PUBLIC_OUT = "public/globe.json";
const COUNTRY_DIR = "public/countries";
const PROVIDER = "polymarket";
const CHECK_UNCHANGED = ["data/events.json", "data/tagged.json", "data/excluded-multileg.json", "data/jupiter-tagged.json"];

async function sha256(path: string): Promise<string> {
  const h = createHash("sha256");
  for await (const chunk of createReadStream(path)) h.update(chunk);
  return h.digest("hex");
}

async function main() {
  const hashesBefore = await Promise.all(CHECK_UNCHANGED.map(sha256));

  const { meta, events } = await readJupiter(EVENTS_FILE);
  const taggedRows: any[] = JSON.parse(await readFile(TAGGED_FILE, "utf8"));
  const tagged = new Map(taggedRows.map((r) => [`${r.provider}|${r.eventId}`, r]));

  const selected: GEvent[] = [];
  for (const ev of events) {
    if (ev.provider !== PROVIDER || isMultiLegJupiter(ev)) continue;
    const row = tagged.get(`${ev.provider}|${ev.eventId}`);
    if (!row) throw new Error(`${ev.provider} event ${ev.eventId} is not multi-leg but missing from ${TAGGED_FILE}`);
    const ge = toGlobeEvent(ev, meta.fetchedAt);
    // Consistency check: the shared matcher must reproduce the stored tag.
    if (row.active && (ge?.countries[0] ?? "NONE") !== row.country)
      throw new Error(`tag mismatch for ${ev.eventId}: stored ${row.country}, recomputed ${ge?.countries[0] ?? "NONE"}`);
    if (ge) selected.push(ge);
  }

  const { globe, countries, missingCentre } = buildSnapshot(selected, meta.fetchedAt);
  await writeFile(OUT, JSON.stringify(globe));
  await mkdir(COUNTRY_DIR, { recursive: true });
  await writeFile(PUBLIC_OUT, JSON.stringify(globe));
  const size = (await stat(OUT)).size;

  // One file per country, all of its active events. Stale files from earlier builds are removed.
  for (const f of await readdir(COUNTRY_DIR))
    if (/^[A-Z]{2}\.json$/.test(f) && !countries[f.slice(0, 2)]) await unlink(`${COUNTRY_DIR}/${f}`);
  const countryFiles: { file: string; bytes: number }[] = [];
  for (const c of Object.values(countries)) {
    const body = JSON.stringify(c);
    const file = `${COUNTRY_DIR}/${c.code}.json`;
    await writeFile(file, body);
    countryFiles.push({ file, bytes: Buffer.byteLength(body) });
  }
  const largest = [...countryFiles].sort((a, b) => b.bytes - a.bytes)[0];

  const hashesAfter = await Promise.all(CHECK_UNCHANGED.map(sha256));

  // ---------- report ----------
  const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
  const two = selected.filter((e) => e.countries.length === 2);
  const catCounts = new Map<string, number>();
  for (const e of selected) catCounts.set(e.category, (catCounts.get(e.category) ?? 0) + 1);
  const byEvents = [...globe.countries].sort((a, b) => b.activeEvents - a.activeEvents || b.volume24hUsd - a.volume24hUsd);
  const noPrice = selected.filter((e) => e.markets.length === 0).length;
  const rand = mulberry32(20261202);

  console.log(
    [
      `GLOBE FILE: ${OUT}, ${(size / 1024).toFixed(1)} KB`,
      `COUNTRY FILES: ${countryFiles.length} files in ${COUNTRY_DIR}, ${(countryFiles.reduce((n, f) => n + f.bytes, 0) / 1024).toFixed(1)} KB total, largest ${largest.file} ${(largest.bytes / 1024).toFixed(1)} KB`,
      `ACTIVE TAGGED EVENTS: ${selected.length}   COUNTRIES: ${globe.countries.length}   TOTAL 24H VOLUME: ${usd(globe.totals.volume24hUsd)}`,
      `TWO-COUNTRY EVENTS: ${two.length}`,
      `15 TWO-COUNTRY EXAMPLES:`,
      ...sample(two, 15, rand).map((e) => `${e.title} | ${e.countries[0]} | ${e.countries[1]}`),
      `RECATEGORISED TO WEATHER: ${selected.filter((e) => e.recategorised).length}`,
      `CATEGORIES: ${[...catCounts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k, v]) => `${k}: ${v}`).join(", ")}`,
      `TOP 20 BY ACTIVE EVENTS: ${byEvents.slice(0, 20).map((c) => `${c.code}: ${c.activeEvents}`).join(", ")}`,
      `TOP 20 BY 24H VOLUME: ${globe.countries.slice(0, 20).map((c) => `${c.code}: ${usd(c.volume24hUsd)}`).join(", ")}`,
      `COUNTRIES MISSING A CENTRE POINT: ${missingCentre.length ? missingCentre.join(", ") : "none"}`,
      `EVENTS WITH NO OPEN MARKET PRICE: ${noPrice}`,
      `EXISTING FILES UNCHANGED: ${CHECK_UNCHANGED.map((f, i) => `${f} ${hashesBefore[i] === hashesAfter[i] ? "yes" : "NO"}`).join(", ")}`,
    ].join("\n"),
  );
  const from = new Map<string, number>();
  for (const e of selected) if (e.recategorised) from.set(e.recategorised, (from.get(e.recategorised) ?? 0) + 1);
  console.log(`\n(recategorised to weather, by original category: ${[...from].map(([k, v]) => `${k}: ${v}`).join(", ")})`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.stack ?? err.message : err);
  process.exit(1);
});
