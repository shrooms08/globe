// Faceted planet geometry, ported from design/globe-planet.js (buildGlobe / loadWorld).
// IcosahedronGeometry(1, 28) -> 16,820 non-indexed faces. Each face is classed by its centroid with a
// point-in-polygon test against Natural Earth 110m country shapes (world-atlas, bundled locally) and gets
// one vertex colour. Land vertices are raised; mountain zones are raised further; sea stays at radius 1.
//
// Pure three.js geometry (no DOM), so it also runs in Node for timing or build-time precompute.

import * as THREE from "three";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import countries110m from "world-atlas/countries-110m.json";
import { theme } from "../../theme";

const D = Math.PI / 180;
export const SPHERE_DETAIL = 28; // 20 * (28 + 1)^2 = 16,820 faces

type Ring = [number, number][];
type Poly = { rings: Ring[]; minX: number; maxX: number; minY: number; maxY: number };
type Country = { name: string; id: string | null; polys: Poly[] };

/** Deterministic per-position noise in [0, 1). */
export const rnd = (x: number, y: number, z: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
const box = (lat: number, lon: number, a: number, b: number, c: number, d: number) => lat >= a && lat <= b && lon >= c && lon <= d;
const mountain = (lat: number, lon: number) =>
  box(lat, lon, 27, 40, 70, 102) || box(lat, lon, -50, 10, -80, -66) || box(lat, lon, 34, 62, -125, -106) || box(lat, lon, 43.5, 47.5, 5, 15);
const DESERT = new Set([
  "Egypt", "Libya", "Algeria", "W. Sahara", "Mauritania", "Mali", "Niger", "Chad", "Sudan", "Saudi Arabia", "Yemen", "Oman",
  "United Arab Emirates", "Qatar", "Kuwait", "Iraq", "Jordan", "Syria", "Iran", "Afghanistan", "Turkmenistan", "Uzbekistan",
  "Kazakhstan", "Mongolia", "Australia", "Namibia", "Botswana", "Somalia", "Eritrea", "Djibouti", "Pakistan",
]);

function tone(name: string, lat: number, lon: number, h: number): string {
  const L = theme.planet.land;
  if (h > 1.046) return L.snow;
  if (h > 1.034) return L.rock;
  if (name === "Antarctica" || name === "Greenland" || lat > 72 || lat < -60) return L.ice;
  if (DESERT.has(name) || box(lat, lon, 25, 38, -118, -103) || box(lat, lon, 36, 46, 75, 108)) return L.sand;
  if (Math.abs(lat) < 14 || lat > 52) return L.forest;
  return L.meadow;
}

function unwrap(ring: Ring): Ring {
  const out: Ring = [];
  let off = 0;
  let prev: number | null = null;
  for (const [x, y] of ring) {
    if (prev !== null) {
      const d = x + off - prev;
      if (d > 180) off -= 360;
      else if (d < -180) off += 360;
    }
    const nx = x + off;
    out.push([nx, y]);
    prev = nx;
  }
  return out;
}

function pip(r: Ring, x: number, y: number): boolean {
  let ins = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const xi = r[i][0], yi = r[i][1], xj = r[j][0], yj = r[j][1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}

function countryAt(cs: Country[], lon: number, lat: number): number {
  for (let i = 0; i < cs.length; i++)
    for (const p of cs[i].polys) {
      if (lat < p.minY || lat > p.maxY) continue;
      for (const xx of [lon, lon + 360, lon - 360]) {
        if (xx < p.minX || xx > p.maxX || !pip(p.rings[0], xx, lat)) continue;
        let hole = false;
        for (let k = 1; k < p.rings.length; k++)
          if (pip(p.rings[k], xx, lat)) { hole = true; break; }
        if (!hole) return i;
      }
    }
  return -1;
}

function loadCountries(): Country[] {
  const topo = countries110m as unknown as Topology<{ countries: GeometryCollection<{ name: string }> }>;
  const fc = feature(topo, topo.objects.countries);
  return fc.features
    .filter((f) => f.geometry)
    .map((f) => {
      const g = f.geometry as GeoJSON.Polygon | GeoJSON.MultiPolygon;
      const polys = (g.type === "Polygon" ? [g.coordinates] : g.coordinates).map((rings0) => {
        const rings = (rings0 as Ring[]).map(unwrap);
        let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
        for (const [x, y] of rings[0]) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
        return { rings, minX, maxX, minY, maxY };
      });
      return { name: String(f.properties?.name ?? ""), id: f.id == null ? null : String(f.id), polys };
    });
}

export type World = {
  geometry: THREE.BufferGeometry;
  /** Country index per face (-1 = sea), for later use (selected-country tint). */
  faceCountry: Int16Array;
  countryNames: string[];
  /** ISO 3166-1 numeric id per country index (world-atlas feature id), null when the shape has none. */
  countryIds: (string | null)[];
  faceCount: number;
};

export function buildWorld(): World {
  const cs = loadCountries();
  const geo = new THREE.IcosahedronGeometry(1, SPHERE_DETAIL);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const n = pos.count;
  // Unique vertices (the geometry is non-indexed), so shared corners get one height.
  const map = new Map<string, number>();
  const vid = new Int32Array(n);
  const U: [number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`;
    let u = map.get(k);
    if (u === undefined) { u = U.length; map.set(k, u); U.push([x, y, z]); }
    vid[i] = u;
  }
  const H = new Float32Array(U.length);
  for (let u = 0; u < U.length; u++) {
    const [x, y, z] = U[u];
    const lat = Math.asin(y) / D, lon = Math.atan2(-z, x) / D;
    let h = 1;
    if (lat < -62 || countryAt(cs, lon, lat) >= 0) {
      h = 1.014 + rnd(x, y, z) * 0.012;
      if (mountain(lat, lon)) h += 0.012 + rnd(z, x, y) * 0.02;
    }
    H[u] = h;
  }
  const F = n / 3;
  const fc = new Int16Array(F);
  const col = new Float32Array(n * 3);
  const c = new THREE.Color();
  for (let f = 0; f < F; f++) {
    let cx = 0, cy = 0, cz = 0, hs = 0, anyLand = false;
    for (let k = 0; k < 3; k++) {
      const i = f * 3 + k;
      cx += pos.getX(i); cy += pos.getY(i); cz += pos.getZ(i);
      const h = H[vid[i]];
      hs += h;
      if (h > 1) anyLand = true;
    }
    const len = Math.hypot(cx, cy, cz), lat = Math.asin(cy / len) / D, lon = Math.atan2(-cz, cx) / D;
    const ci = countryAt(cs, lon, lat);
    fc[f] = ci;
    const land = ci >= 0 || lat < -62;
    if (land) {
      c.set(tone(ci >= 0 ? cs[ci].name : "Antarctica", lat, lon, hs / 3));
      c.offsetHSL(0, 0, (rnd(cx, cy, cz) - 0.5) * 0.05);
    } else {
      c.set(anyLand ? theme.planet.sea.shallows : theme.planet.sea.sea);
      c.offsetHSL(0, 0, (rnd(cx, cy, cz) - 0.5) * 0.018);
    }
    for (let k = 0; k < 3; k++) {
      const o = (f * 3 + k) * 3;
      col[o] = c.r; col[o + 1] = c.g; col[o + 2] = c.b;
    }
  }
  for (let i = 0; i < n; i++) {
    const h = H[vid[i]];
    pos.setXYZ(i, pos.getX(i) * h, pos.getY(i) * h, pos.getZ(i) * h);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return { geometry: geo, faceCountry: fc, countryNames: cs.map((x) => x.name), countryIds: cs.map((x) => x.id), faceCount: F };
}
