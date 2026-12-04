// The icon on top of each marker: one merged, vertex-coloured shape per category, so each kind draws in one call.
// Shapes and sizes: "Icon shapes" in markerSpec (design/premium/spec.json), then x 1.25. "other" (tech, crypto, mentions)
// isn't in the spec; it keeps the small hex gem it had.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { theme, type MarkerCategory } from "@/theme";

const CREAM = theme.planet.markerIcon;
const INK = theme.planet.markerInk;
const SIZE = 1.25;

type Place = { x?: number; y?: number; z?: number; rx?: number; rz?: number };

/** One part in one colour (or coloured per face), reduced to what the marker material needs. */
function part(geometry: THREE.BufferGeometry, colour: string | ((face: number, corners: THREE.Vector3[]) => string), p: Place = {}) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const pos = g.attributes.position;
  const color = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let f = 0; f < pos.count / 3; f++) {
    const corners = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(pos, f * 3 + k));
    c.set(typeof colour === "string" ? colour : colour(f, corners));
    for (let k = 0; k < 3; k++) c.toArray(color, (f * 3 + k) * 3);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", pos);
  out.setAttribute("color", new THREE.BufferAttribute(color, 3));
  if (p.rx) out.rotateX(p.rx);
  if (p.rz) out.rotateZ(p.rz);
  return out.translate(p.x ?? 0, p.y ?? 0, p.z ?? 0);
}

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const ball = (r: number, detail: number) => new THREE.IcosahedronGeometry(r, detail);
const rod = (r: number, h: number, sides = 8) => new THREE.CylinderGeometry(r, r, h, sides);

/** A football: the 12 corners of an icosahedron are the ink patches. The small version just darkens every third face. */
function football(phone: boolean) {
  if (phone) return part(ball(0.027, 0), (f) => (f % 3 === 0 ? INK : CREAM));
  const tips: THREE.Vector3[] = [];
  const base = ball(1, 0).attributes.position;
  for (let i = 0; i < base.count; i++) tips.push(new THREE.Vector3().fromBufferAttribute(base, i));
  const isTip = (v: THREE.Vector3) => tips.some((t) => t.distanceTo(v.clone().normalize()) < 1e-3);
  return part(ball(0.027, 1), (_, corners) => (corners.some(isTip) ? INK : CREAM));
}

function star(phone: boolean) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.013 : 0.031;
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const bevel = phone ? { bevelEnabled: false } : { bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.002, bevelSegments: 1 };
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.008, ...bevel });
  g.center();
  return part(g, CREAM);
}

/** phone: the simpler versions from perfRows. */
export function iconGeometry(cat: MarkerCategory, phone: boolean): THREE.BufferGeometry {
  const accent = theme.category[cat];
  const flat = { rx: Math.PI / 2 };
  const parts: Record<MarkerCategory, () => THREE.BufferGeometry[]> = {
    politics: () => [
      part(box(0.046, 0.034, 0.034), CREAM, { y: -0.006 }),
      part(box(0.03, 0.008, 0.002), accent, { y: -0.004, z: 0.0175 }),
      part(box(0.026, 0.003, 0.006), INK, { y: 0.0115 }),
      part(box(0.02, 0.024, 0.003), accent, { y: 0.022, rz: 0.12 }),
    ],
    sports: () => [football(phone)],
    weather: () =>
      phone
        ? [part(ball(0.021, 1), CREAM, { x: 0.01, y: 0.006 }), part(ball(0.016, 1), CREAM, { x: -0.017, y: -0.002 })]
        : [
            part(ball(0.021, 1), CREAM, { x: 0.002, y: 0.008 }),
            part(ball(0.015, 1), CREAM, { x: -0.02, y: -0.002 }),
            part(ball(0.016, 1), CREAM, { x: 0.022, y: -0.002 }),
            part(box(0.05, 0.012, 0.024), CREAM, { y: -0.01 }),
          ],
    economics: () => [
      ...[[-0.017, 0.018], [0, 0.03], [0.017, 0.044]].map(([x, h], i) => part(box(0.012, h, 0.012), i === 2 ? accent : CREAM, { x, y: -0.022 + h / 2 })),
      part(box(0.054, 0.004, 0.016), INK, { y: -0.024 }),
    ],
    culture: () => [star(phone)],
    esports: () => [
      part(box(0.044, 0.02, 0.016), CREAM, { y: 0.002 }),
      part(rod(0.011, 0.016), CREAM, { ...flat, x: -0.021, y: -0.006 }),
      part(rod(0.011, 0.016), CREAM, { ...flat, x: 0.021, y: -0.006 }),
      part(box(0.012, 0.004, 0.003), INK, { x: -0.015, y: 0.002, z: 0.0085 }),
      part(box(0.004, 0.012, 0.003), INK, { x: -0.015, y: 0.002, z: 0.0085 }),
      part(rod(0.0034, 0.003), accent, { ...flat, x: 0.012, y: 0.006, z: 0.0088 }),
      part(rod(0.0034, 0.003), accent, { ...flat, x: 0.019, y: -0.001, z: 0.0088 }),
    ],
    other: () => [
      part(new THREE.ConeGeometry(0.022, 0.018, 6), CREAM, { y: 0.012 }),
      part(new THREE.ConeGeometry(0.022, 0.03, 6), CREAM, { y: -0.018, rx: Math.PI }),
      part(rod(0.023, 0.006, 6), accent),
    ],
  };
  return mergeGeometries(parts[cat]()).scale(SIZE, SIZE, SIZE);
}
