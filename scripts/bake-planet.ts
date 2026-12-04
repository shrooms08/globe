// Bakes the planet's geometry: npm run bake:planet. Writes src/components/Planet/baked/planet-<detail>.bin.gz, which the
// browser unpacks instead of working out 177 country shapes itself. Rules: threeSpec in design/premium/spec.json.
//
// File, little-endian: uint32 vertices V, faces F, length L of the id list; L bytes of JSON (country ids, padded with
// spaces to a multiple of 4); int16 x, y, z per vertex (RANGE = 1); uint16 a, b, c per face; uint8 r, g, b (sRGB) per
// face; uint8 country per face (index into the id list, 255 for none). Vertices and faces are stored as differences from the
// one before, which halves the download.

import { mkdirSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import * as THREE from "three";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import countries110m from "world-atlas/countries-110m.json";
import { DETAIL, RANGE } from "../src/components/Planet/world.ts";
import { theme } from "../src/theme.ts";

const OUT = "src/components/Planet/baked";
const D = Math.PI / 180;
const { sea, land } = theme.planet;

type Ring = [number, number][];
type Poly = { rings: Ring[]; minX: number; maxX: number; minY: number; maxY: number };
type Country = { name: string; id: string | null; polys: Poly[] };

/** Deterministic per-position noise in [0, 1). */
const rnd = (x: number, y: number, z: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
const box = (lat: number, lon: number, a: number, b: number, c: number, d: number) => lat >= a && lat <= b && lon >= c && lon <= d;
const isMountain = (lat: number, lon: number) =>
  box(lat, lon, 27, 40, 70, 102) || box(lat, lon, -50, 10, -80, -66) || box(lat, lon, 34, 62, -125, -106) || box(lat, lon, 43.5, 47.5, 5, 15);
const DESERT = new Set([
  "Egypt", "Libya", "Algeria", "W. Sahara", "Mauritania", "Mali", "Niger", "Chad", "Sudan", "Saudi Arabia", "Yemen", "Oman",
  "United Arab Emirates", "Qatar", "Kuwait", "Iraq", "Jordan", "Syria", "Iran", "Afghanistan", "Turkmenistan", "Uzbekistan",
  "Kazakhstan", "Mongolia", "Australia", "Namibia", "Botswana", "Somalia", "Eritrea", "Djibouti", "Pakistan",
]);

function landTone(name: string, lat: number, lon: number, h: number): string {
  if (h > 1.046) return land.snow;
  if (h > 1.034) return land.rock;
  if (name === "Antarctica" || name === "Greenland" || lat > 72 || lat < -60) return land.ice;
  if (DESERT.has(name) || box(lat, lon, 25, 38, -118, -103) || box(lat, lon, 36, 46, 75, 108)) return land.sand;
  if (Math.abs(lat) < 14 || lat > 52) return land.forest;
  return land.meadow;
}
/** Sea colour by distance from land, in mesh edges. */
const seaTone = (edges: number) => (edges <= 0 ? sea.shallows : edges <= 1 ? sea.mid : edges <= 6 ? sea.sea : sea.deep);

/** Longitudes as one continuous line, for shapes that cross the date line. */
function unwrap(ring: Ring): Ring {
  let off = 0;
  let prev: number | null = null;
  return ring.map(([x, y]) => {
    if (prev !== null && x + off - prev > 180) off -= 360;
    else if (prev !== null && x + off - prev < -180) off += 360;
    prev = x + off;
    return [prev, y];
  });
}
function inRing(r: Ring, x: number, y: number) {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i];
    const [xj, yj] = r[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const topo = countries110m as unknown as Topology<{ countries: GeometryCollection<{ name: string }> }>;
const countries: Country[] = feature(topo, topo.objects.countries).features.flatMap((f) => {
  const g = f.geometry;
  if (g.type !== "Polygon" && g.type !== "MultiPolygon") return [];
  const polys = (g.type === "Polygon" ? [g.coordinates] : g.coordinates).map((raw) => {
    const rings = (raw as Ring[]).map(unwrap);
    const xs = rings[0].map((p) => p[0]);
    const ys = rings[0].map((p) => p[1]);
    return { rings, minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
  });
  return [{ name: f.properties.name, id: f.id === undefined ? null : String(f.id), polys }];
});
/** The country at a point, or -1. */
function countryAt(lon: number, lat: number): number {
  return countries.findIndex((c) =>
    c.polys.some((p) => lat >= p.minY && lat <= p.maxY && [lon, lon + 360, lon - 360].some((x) =>
      x >= p.minX && x <= p.maxX && inRing(p.rings[0], x, lat) && !p.rings.slice(1).some((hole) => inRing(hole, x, lat)))),
  );
}

function bake(detail: number) {
  // The icosahedron comes as separate triangles: find the shared vertices.
  const pos = new THREE.IcosahedronGeometry(1, detail).attributes.position;
  const seen = new Map<string, number>();
  const verts: [number, number, number][] = [];
  const index = new Uint16Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const v: [number, number, number] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    const key = v.map((n) => Math.round(n * 1e4)).join();
    let at = seen.get(key);
    if (at === undefined) {
      seen.set(key, (at = verts.length));
      verts.push(v);
    }
    index[i] = at;
  }
  const V = verts.length;
  const F = pos.count / 3;

  const height = verts.map(([x, y, z]) => {
    const lat = Math.asin(y) / D;
    const lon = Math.atan2(-z, x) / D;
    if (lat >= -62 && countryAt(lon, lat) < 0) return 1;
    return 1.014 + rnd(x, y, z) * 0.012 + (isMountain(lat, lon) ? 0.012 + rnd(z, x, y) * 0.02 : 0);
  });

  // Distance from land in mesh edges, for the ocean bands.
  const near: number[][] = verts.map(() => []);
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = index.subarray(i, i + 3);
    near[a].push(b, c);
    near[b].push(a, c);
    near[c].push(a, b);
  }
  const edges = height.map((h) => (h > 1 ? 0 : Infinity));
  const queue = edges.flatMap((e, v) => (e === 0 ? [v] : []));
  for (let q = 0; q < queue.length; q++) for (const v of near[queue[q]]) if (edges[v] === Infinity) { edges[v] = edges[queue[q]] + 1; queue.push(v); }

  const colour = new Uint8Array(F * 3);
  const country = new Uint8Array(F);
  const c = new THREE.Color();
  for (let f = 0; f < F; f++) {
    const tri = [...index.subarray(f * 3, f * 3 + 3)];
    const [x, y, z] = [0, 1, 2].map((k) => tri.reduce((n, v) => n + verts[v][k], 0));
    const lat = Math.asin(y / Math.hypot(x, y, z)) / D;
    const lon = Math.atan2(-z, x) / D;
    const at = countryAt(lon, lat);
    const isLand = at >= 0 || lat < -62;
    country[f] = at < 0 ? 255 : at;
    c.set(isLand ? landTone(at < 0 ? "Antarctica" : countries[at].name, lat, lon, tri.reduce((n, v) => n + height[v], 0) / 3) : seaTone(Math.min(...tri.map((v) => edges[v]))));
    c.offsetHSL(0, 0, (rnd(x, y, z) - 0.5) * (isLand ? 0.06 : 0.02));
    const hex = c.getHex();
    colour.set([hex >> 16, (hex >> 8) & 255, hex & 255], f * 3);
  }

  const xyz = new Int16Array(V * 3);
  verts.forEach((v, i) => v.forEach((n, k) => { xyz[i * 3 + k] = Math.round(((n * height[i]) / RANGE) * 32767); }));
  const steps = <T extends Int16Array | Uint16Array>(a: T) => a.map((n, i) => n - (i >= 3 ? a[i - 3] : 0)) as T;
  let ids = JSON.stringify(countries.map((x) => x.id));
  ids = ids.padEnd(Math.ceil(ids.length / 4) * 4);
  const bytes = (a: ArrayBufferView) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
  const raw = Buffer.concat([bytes(new Uint32Array([V, F, ids.length])), Buffer.from(ids), bytes(steps(xyz)), bytes(steps(index)), bytes(colour), bytes(country)]);
  const file = `${OUT}/planet-${detail}.bin.gz`;
  writeFileSync(file, gzipSync(raw, { level: 9 }));
  console.log(`${file}: ${V} vertices, ${F} faces, ${(raw.length / 1024).toFixed(0)} KB raw, ${(gzipSync(raw, { level: 9 }).length / 1024).toFixed(0)} KB gzipped`);
}

if (countries.length >= 255) throw new Error("too many countries for one byte");
mkdirSync(OUT, { recursive: true });
for (const detail of Object.values(DETAIL)) bake(detail);
