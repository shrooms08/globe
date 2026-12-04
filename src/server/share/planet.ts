// Draws the planet for share images, on the server: the same land, markers, lights and camera as the page, as flat
// triangles with a depth buffer. The result only depends on the data, so it can be cached.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import * as THREE from "three";
import { ANCHOR_OVERRIDES } from "../../components/Planet/anchors";
import { cluster } from "../../components/Planet/crowding";
import { makeMarker, MarkerField } from "../../components/Planet/markers";
import { addLights, makeStars } from "../../components/Planet/materials";
import { readWorld, type World } from "../../components/Planet/world";
import { markerCategory, type GlobeFile } from "../../lib/globe-data";
import { theme } from "../../theme";

export const WIDTH = 1200;
export const HEIGHT = 630;
/** Drawn at twice the size, then scaled down for smooth edges. */
export const SCALE = 2;
const W = WIDTH * SCALE;
const H = HEIGHT * SCALE;
const D = Math.PI / 180;
const RECEDE = 0.62;
const TINT_TO_WHITE = 0.4;
const HALO = 1.12;

/** Radius as a share of the image's height, and the centre. */
export type Frame = { lat: number; lon: number; r: number; cx: number; cy: number };

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const encode = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);

let land: Promise<World> | null = null;
const loadLand = () =>
  (land ??= readFile(path.join(/*turbopackIgnore: true*/ process.cwd(), "src/components/Planet/baked/planet-32.bin.gz"))
    .then((b) => { const d = gunzipSync(b); return readWorld(d.buffer.slice(d.byteOffset, d.byteOffset + d.length) as ArrayBuffer); })
    .catch((err) => { land = null; throw err; }));

/** The sky behind the planet: design "Share", radial-gradient(110% 120% at 72% 40%). */
function sky(out: Uint8Array) {
  const stops = [theme.background.skyGlow, theme.background.sky, theme.background.deepSpace].map(rgb);
  for (let y = 0, i = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const t = Math.min(1, Math.hypot((x / W - 0.72) / 1.1, (y / H - 0.4) / 1.2)) * 2;
      const [a, b] = t < 1 ? [stops[0], stops[1]] : [stops[1], stops[2]];
      for (let k = 0; k < 3; k++) out[i++] = a[k] + (b[k] - a[k]) * (t < 1 ? t : t - 1);
    }
}

/** RGB pixels, WIDTH x HEIGHT times SCALE. focus: this country is tinted and its marker stands out. */
export async function drawPlanet(data: GlobeFile, frame: Frame, focus: string | null): Promise<Uint8Array> {
  const world = await loadLand();
  const out = new Uint8Array(W * H * 3);
  sky(out);

  // The page's camera (Planet.tsx: placeCamera).
  const radiusPx = frame.r * HEIGHT;
  const camera = new THREE.PerspectiveCamera(30, WIDTH / HEIGHT, 0.05, 100);
  const distance = 1 / Math.sin(Math.atan((radiusPx * Math.tan(15 * D)) / (HEIGHT / 2)));
  camera.position.set(0, 0, distance);
  camera.setViewOffset(WIDTH, HEIGHT, WIDTH / 2 - frame.cx * WIDTH, HEIGHT / 2 - frame.cy * HEIGHT, WIDTH, HEIGHT);
  camera.updateMatrixWorld();
  const toScreen = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const tilt = new THREE.Group();
  const spin = new THREE.Group();
  tilt.add(spin);
  tilt.rotation.x = frame.lat * D;
  spin.rotation.y = -Math.PI / 2 - frame.lon * D;
  tilt.updateMatrixWorld(true);

  // Stars, then the glow around the planet.
  const stars = makeStars(false, 1).points.geometry;
  for (let i = 0; i < stars.attributes.position.count; i++) {
    const [px, py] = [((stars.attributes.position.getX(i) + 1) / 2) * W, ((1 - stars.attributes.position.getY(i)) / 2) * H];
    const size = (stars.attributes.aSize.getX(i) * SCALE) / 2;
    for (let y = Math.max(0, Math.ceil(py - size)); y < Math.min(H, py + size); y++)
      for (let x = Math.max(0, Math.ceil(px - size)); x < Math.min(W, px + size); x++) {
        const a = Math.max(0, 1 - Math.hypot(x - px, y - py) / size) * stars.attributes.aBright.getX(i);
        for (let k = 0, at = (y * W + x) * 3; k < 3; k++) out[at + k] += (255 - out[at + k]) * a;
      }
  }
  const glow = new THREE.Color(theme.planet.sea.atmosphere).toArray();
  const [ex, ey] = [camera.projectionMatrixInverse.elements[0], camera.projectionMatrixInverse.elements[5]];
  const [ox, oy] = [camera.projectionMatrixInverse.elements[12], camera.projectionMatrixInverse.elements[13]];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const rx = ((x / W) * 2 - 1) * ex + ox;
      const ry = (1 - (y / H) * 2) * ey + oy;
      const n = Math.sqrt(rx * rx + ry * ry + 1);
      const b = distance / n; // along the ray, the point nearest the planet's centre
      const inside = HALO * HALO - distance * distance + b * b;
      if (inside <= 0) continue;
      const a = Math.pow(Math.min(1, Math.sqrt(inside) / HALO / 0.42), 1.6) * 0.5;
      const at = (y * W + x) * 3;
      for (let k = 0; k < 3; k++) out[at + k] = Math.min(255, out[at + k] * (1 - a * a) + 255 * glow[k] * a * a);
    }

  // Triangles.
  const scene = new THREE.Scene();
  addLights(scene, false);
  const lights = scene.children.filter((l) => l instanceof THREE.DirectionalLight).map((l) => ({ dir: l.position.clone().normalize(), c: l.color.clone().multiplyScalar(l.intensity / Math.PI) }));
  const hemi = scene.children.find((l) => l instanceof THREE.HemisphereLight)!;
  const [up, down] = [hemi.color, hemi.groundColor].map((c) => c.clone().multiplyScalar(hemi.intensity / Math.PI));
  const rim = new THREE.Color(theme.planet.sea.rim);
  const depth = new Float32Array(W * H).fill(Infinity);
  const [a, b, c, normal, edge, view] = Array.from({ length: 6 }, () => new THREE.Vector3());
  const lit = new THREE.Color();
  /** a, b and c in the world; albedo in linear light. */
  const triangle = (albedo: THREE.Color, rimmed: boolean) => {
    normal.subVectors(b, a).cross(edge.subVectors(c, a)).normalize();
    view.copy(camera.position).sub(a).normalize();
    const facing = normal.dot(view);
    if (facing <= 0) return;
    lit.copy(down).lerp(up, normal.y * 0.5 + 0.5);
    for (const l of lights) { const k = Math.max(0, normal.dot(l.dir)); lit.r += l.c.r * k; lit.g += l.c.g * k; lit.b += l.c.b * k; }
    const edgeLight = rimmed ? Math.pow(1 - facing, 3) * 0.32 : 0;
    const [R, G, B] = (["r", "g", "b"] as const).map((k) => Math.min(255, 255 * (encode(Math.min(1, lit[k] * albedo[k])) + rim[k] * edgeLight)));
    for (const p of [a, b, c]) { p.applyMatrix4(toScreen); p.x = ((p.x + 1) / 2) * W; p.y = ((1 - p.y) / 2) * H; }
    const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    if (!area) return;
    const x0 = Math.max(0, Math.ceil(Math.min(a.x, b.x, c.x) - 0.5)), x1 = Math.min(W - 1, Math.floor(Math.max(a.x, b.x, c.x) - 0.5));
    const y0 = Math.max(0, Math.ceil(Math.min(a.y, b.y, c.y) - 0.5)), y1 = Math.min(H - 1, Math.floor(Math.max(a.y, b.y, c.y) - 0.5));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const u = ((b.x - x - 0.5) * (c.y - y - 0.5) - (b.y - y - 0.5) * (c.x - x - 0.5)) / area;
        const v = ((c.x - x - 0.5) * (a.y - y - 0.5) - (c.y - y - 0.5) * (a.x - x - 0.5)) / area;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const z = u * a.z + v * b.z + (1 - u - v) * c.z;
        const at = y * W + x;
        if (z >= depth[at]) continue;
        depth[at] = z;
        out[at * 3] = R; out[at * 3 + 1] = G; out[at * 3 + 2] = B;
      }
  };

  const open = focus ? data.countries.find((x) => x.code === focus) : undefined;
  const tint = new THREE.Color(theme.category[open ? markerCategory(open) : "other"]).lerp(new THREE.Color(theme.planet.land.selectedMix), TINT_TO_WHITE);
  world.setTinted(open?.ccn3 ?? null);
  const { position, color } = world.geometry.attributes;
  const colour = new THREE.Color();
  for (let i = 0; i < position.count; i += 3) {
    a.fromBufferAttribute(position, i).applyMatrix4(spin.matrixWorld);
    b.fromBufferAttribute(position, i + 1).applyMatrix4(spin.matrixWorld);
    c.fromBufferAttribute(position, i + 2).applyMatrix4(spin.matrixWorld);
    triangle(open && world.tint.getX(i) ? tint : colour.fromBufferAttribute(color as THREE.BufferAttribute, i), true);
  }

  const markers = data.countries.filter((x) => x.activeEvents > 0).map((x) =>
    makeMarker({ code: x.code, name: x.name, ccn3: x.ccn3, ...(ANCHOR_OVERRIDES[x.code] ?? { lat: x.lat, lng: x.lng }), byCategory: {}, all: { category: markerCategory(x), events: x.activeEvents, volume24hUsd: x.volume24hUsd } }));
  const standing = cluster(markers.map((m) => ({ code: m.code, volume: m.view.volume24hUsd, dir: m.dir })), radiusPx, focus);
  for (const m of markers) {
    const on = standing.has(m.code) ? 1 : 0;
    Object.assign(m, { ground: world.groundAt(m.dir), aim: { up: on, pad: on || 0.5, recede: 1 }, column: on, icon: on, pad: on || 0.5, recede: focus && m.code !== focus ? RECEDE : 1 });
  }
  const field = new MarkerField(markers.length, true);
  field.update(markers, {
    dt: 1, t: 0, radiusPx, maxVolume: Math.max(...markers.map((m) => m.view.volume24hUsd)), selected: focus, calm: true, ambient: 0, fillMs: null,
    camera: spin.worldToLocal(camera.position.clone()), ripple: { codes: [], p: 1 },
  });
  const place = new THREE.Matrix4();
  for (const mesh of field.group.children as THREE.InstancedMesh[]) {
    if (!mesh.visible) continue;
    const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
    for (let n = 0; n < mesh.count; n++) {
      mesh.getMatrixAt(n, place);
      place.premultiply(spin.matrixWorld);
      if (mesh.instanceColor) mesh.getColorAt(n, colour);
      for (let i = 0; i < g.attributes.position.count; i += 3) {
        a.fromBufferAttribute(g.attributes.position, i).applyMatrix4(place);
        b.fromBufferAttribute(g.attributes.position, i + 1).applyMatrix4(place);
        c.fromBufferAttribute(g.attributes.position, i + 2).applyMatrix4(place);
        if (!mesh.instanceColor) colour.fromBufferAttribute(g.attributes.color as THREE.BufferAttribute, i);
        triangle(colour, false);
      }
    }
  }
  return out;
}
