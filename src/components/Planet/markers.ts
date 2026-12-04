// Country markers (markerSpec in design/premium/spec.json): a hex pad, a column as tall as the country's 24h volume, a cap
// and a category icon. Every part is one instanced mesh for all countries, so the whole set takes about 10 draw calls.

import * as THREE from "three";
import { theme, type MarkerCategory } from "@/theme";
import { iconGeometry } from "./icons";
import { EASE } from "./motion";

const ANCHOR_RADIUS = 1.012; // until the land has loaded
const PAD_H = 0.012;
const CAP_H = 0.012;
const ICON_ABOVE_CAP = 0.034; // plus the cap: the icon's centre is 0.046 above the column
const EASE_TAU = 0.075; // s; colours and heights are about 95% there after 225 ms
const STAR_LEAN = 0.8; // the star leans back toward the camera this far, so it never shows its edge
const D = Math.PI / 180;
const CATEGORIES = Object.keys(theme.category) as MarkerCategory[];

/** lat/lng to a vector: longitude 0 on +X, north on +Y. */
export const ll2v = (lat: number, lon: number, r = 1) =>
  new THREE.Vector3(Math.cos(lat * D) * Math.cos(lon * D) * r, Math.sin(lat * D) * r, -Math.cos(lat * D) * Math.sin(lon * D) * r);

/** Marker size against the planet, whose radius on screen is radiusPx. */
export const zoomScale = (radiusPx: number) => Math.min(1.45, Math.max(0.5, Math.pow(351 / radiusPx, 0.55)));

/** Per-country numbers for one view (All, or one category). */
export type MarkerView = { category: MarkerCategory; events: number; volume24hUsd: number };
export type MarkerData = {
  code: string;
  name: string;
  lat: number;
  lng: number;
  ccn3: string | null;
  all: MarkerView; // the All view: largest category, all events and volume
  byCategory: Partial<Record<MarkerCategory, { events: number; volume24hUsd: number }>>;
};

export type Marker = MarkerData & {
  dir: THREE.Vector3;
  ground: number; // distance from the planet's centre
  phase: number;
  view: MarkerView;
  inFilter: boolean;
  /** Codes folded into this marker, when it leads a cluster. */
  members: string[];
  /** The marker this one folded into. */
  leader: string | null;
  folded: boolean;
  facing: number; // 1 straight at the camera, 0 at the edge
  /** Where it is going: standing up or not, its pad, and whether it recedes behind the open country. */
  aim: { up: number; pad: number; recede: number };
  // moved by tweens (Planet.tsx)
  column: number; // 0 hidden .. 1 up
  pad: number;
  icon: number;
  recede: number;
  hover: number;
  press: number;
  bounce: number;
  bump: number;
  // eased in update()
  height: number;
  iconCategory: MarkerCategory;
  pads: THREE.Color;
  columns: THREE.Color;
  caps: THREE.Color;
};

const shade = (cat: MarkerCategory, saturation: number, lightness: number) => new THREE.Color(theme.category[cat]).offsetHSL(0, saturation, lightness);
const COLOURS = Object.fromEntries(CATEGORIES.map((c) => [c, { pad: shade(c, -0.05, -0.16), dim: shade(c, -0.3, -0.36), column: shade(c, 0, 0), cap: shade(c, 0, 0.07) }])) as
  Record<MarkerCategory, Record<"pad" | "dim" | "column" | "cap", THREE.Color>>;

export function makeMarker(d: MarkerData): Marker {
  const c = COLOURS[d.all.category];
  return {
    ...d,
    dir: ll2v(d.lat, d.lng).normalize(),
    ground: ANCHOR_RADIUS,
    phase: ((d.lat * 7 + d.lng * 3) % 6.28) + 6.28,
    view: d.all,
    inFilter: true, members: [], leader: null, folded: false, facing: 0, aim: { up: 0, pad: 0, recede: 1 },
    column: 0, pad: 0, icon: 0, recede: 1, hover: 1, press: 1, bounce: 1, bump: 0, height: 0, iconCategory: d.all.category,
    pads: c.pad.clone(), columns: c.column.clone(), caps: c.cap.clone(),
  };
}

/** What every marker needs to know about this frame. */
export type Frame = {
  dt: number;
  t: number;
  radiusPx: number;
  maxVolume: number;
  selected: string | null;
  /** Reduced motion: colours and heights change at once. */
  calm: boolean;
  /** Camera position in the planet's own turning space. */
  camera: THREE.Vector3;
  /** 0: no bobbing, swaying or looping rings. */
  ambient: number;
  /** These countries' ripple, 0 to 1. */
  ripple: { codes: string[]; p: number };
  /** ms since the selected country's order filled; null: not now. */
  fillMs: number | null;
};

const PARTS_PER_RING = 2;
// An order filled (fillTimeline): three rings one after the other, and hexes thrown up from the marker.
const FILL_RINGS_MS = [0, 140, 280];
const FILL_RING_MS = 1100;
const SPARKS = 14;
const SPARK_SIZE = 0.45; // of a pad
const SPARK_COLOURS = [...CATEGORIES.slice(0, 6).map((c) => new THREE.Color(theme.category[c])), new THREE.Color(theme.planet.markerIcon)];
const UP = new THREE.Vector3(0, 1, 0);
const RIGHT = new THREE.Vector3(1, 0, 0);

export class MarkerField {
  readonly group = new THREE.Group();
  private readonly discs: THREE.InstancedMesh; // pads and, upside down, caps: one shape saves a draw call
  private readonly columns: THREE.InstancedMesh;
  private readonly icons: Record<MarkerCategory, THREE.InstancedMesh>;
  private readonly rings: THREE.InstancedMesh;
  private readonly ringAlpha: THREE.InstancedBufferAttribute;
  private readonly hits: THREE.InstancedMesh;
  private hitMarkers: Marker[] = [];

  private readonly base = new THREE.Matrix4();
  private readonly local = new THREE.Matrix4();
  private readonly turn = new THREE.Quaternion();
  private readonly at = new THREE.Vector3();
  private readonly by = new THREE.Vector3();
  private readonly lean = new THREE.Quaternion();
  private readonly flip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
  private readonly none = new THREE.Quaternion();
  private readonly spinning = new THREE.Euler();

  constructor(capacity: number, phone: boolean) {
    const standard = (vertexColors: boolean) => new THREE.MeshStandardMaterial({ vertexColors, flatShading: true, roughness: 0.82, metalness: 0 });
    const instanced = (g: THREE.BufferGeometry, m: THREE.Material, n: number, coloured: boolean) => {
      const mesh = new THREE.InstancedMesh(g, m, n);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (coloured) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.group.add(mesh);
      return mesh;
    };
    const plain = standard(false);
    this.discs = instanced(new THREE.CylinderGeometry(0.03, 0.034, PAD_H, 6).translate(0, PAD_H / 2, 0), plain, capacity * 2 + SPARKS, true);
    this.columns = instanced(new THREE.CylinderGeometry(0.011, 0.015, 1, 6).translate(0, 0.5, 0), plain, capacity, true);
    const painted = standard(true);
    this.icons = Object.fromEntries(CATEGORIES.map((c) => [c, instanced(iconGeometry(c, phone), painted, capacity, false)])) as Record<MarkerCategory, THREE.InstancedMesh>;

    const ringShape = new THREE.RingGeometry(0.034, 0.046, 6, 1, Math.PI / 2).rotateX(-Math.PI / 2);
    this.ringAlpha = new THREE.InstancedBufferAttribute(new Float32Array(16), 1).setUsage(THREE.DynamicDrawUsage);
    ringShape.setAttribute("aAlpha", this.ringAlpha);
    this.rings = instanced(ringShape, ringMaterial(), 16, true);

    // Never drawn: the raycaster still finds what isn't visible.
    this.hits = instanced(new THREE.CylinderGeometry(0.055, 0.055, 1, 8).translate(0, 0.5, 0), new THREE.MeshBasicMaterial(), capacity, false);
    this.hits.visible = false;
    this.hits.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2);
  }

  get capacity() { return this.columns.instanceMatrix.count; }

  private set(mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, turn: THREE.Quaternion, sx: number, sy: number, sz: number) {
    this.local.compose(this.at.set(x, y, z), turn, this.by.set(sx, sy, sz)).premultiply(this.base);
    mesh.setMatrixAt(i, this.local);
  }

  /** Hexes flying up from the marker whose frame is this.base, falling back and shrinking away. */
  private sparks(disc: number, ms: number, from: number): number {
    const s = ms / 1000;
    for (let i = 0; i < SPARKS; i++) {
      const vary = ((i * 37) % 14) / 14;
      const left = 1 - ms / (900 + vary * 200);
      if (left <= 0) continue;
      const a = (i / SPARKS) * Math.PI * 2 + vary * 0.4;
      const out = (0.2 + vary * 0.15) * s;
      this.lean.setFromEuler(this.spinning.set(s * vary * 8, s * 5, 0));
      const size = SPARK_SIZE * Math.min(1, left * 2);
      this.discs.setColorAt(disc, SPARK_COLOURS[i % SPARK_COLOURS.length]);
      this.set(this.discs, disc++, Math.cos(a) * out, from + (0.7 + vary * 0.3) * s - 0.9 * s * s, Math.sin(a) * out, this.lean, size, size, size);
    }
    return disc;
  }

  /** Write every marker's instances. True while a colour or height is still changing. */
  update(markers: Marker[], f: Frame): boolean {
    const a = f.calm ? 1 : 1 - Math.exp(-f.dt / EASE_TAU);
    const scale = zoomScale(f.radiusPx);
    const n = { disc: 0, column: 0, ring: 0, hit: 0 };
    const iconCount = Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as Record<MarkerCategory, number>;
    let changing = false;
    const ease = (now: number, goal: number) => {
      if (Math.abs(goal - now) < 1e-3) return goal;
      changing = true;
      return now + (goal - now) * a;
    };
    this.hitMarkers = [];

    for (const m of markers) {
      const target = COLOURS[m.view.category];
      const pad = m.aim.up ? target.pad : target.dim;
      m.height = ease(m.height, 0.035 + 0.17 * Math.sqrt(f.maxVolume > 0 ? m.view.volume24hUsd / f.maxVolume : 0));
      if (Math.abs(m.columns.r - target.column.r) + Math.abs(m.columns.g - target.column.g) + Math.abs(m.columns.b - target.column.b) > 4e-3) changing = true;
      m.pads.lerp(pad, a);
      m.columns.lerp(target.column, a);
      m.caps.lerp(target.cap, a);

      // Markers shrink away toward the edge of the planet instead of sticking out sideways.
      this.at.copy(m.dir).multiplyScalar(m.ground);
      m.facing = this.by.copy(f.camera).sub(this.at).normalize().dot(m.dir);
      const h = Math.min(1, Math.max(0, (m.facing - 0.05) / 0.3));
      const size = scale * m.recede * m.hover * m.press * m.bounce * h * h * (3 - 2 * h);
      if (size < 1e-3) continue;

      const column = Math.max(1e-4, m.height * m.column * (1 + 0.1 * m.bump));
      const width = Math.min(1, m.column * 1.5);
      const top = PAD_H + column;
      this.turn.setFromUnitVectors(UP, m.dir);
      this.base.compose(this.at, this.turn, this.by.setScalar(size));

      // A marker can be picked as soon as it starts to grow. A folded one can't.
      if (m.aim.up && m.facing > 0.15) {
        this.set(this.hits, n.hit++, 0, 0, 0, this.none, 1, PAD_H + m.height + 0.08, 1);
        this.hitMarkers.push(m);
      }
      if (m.pad > 0.01) {
        this.discs.setColorAt(n.disc, m.pads);
        this.set(this.discs, n.disc++, 0, 0, 0, this.none, m.pad, m.pad, m.pad);
      }
      if (m.column > 0.01) {
        this.columns.setColorAt(n.column, m.columns);
        this.set(this.columns, n.column++, 0, PAD_H, 0, this.none, width, column, width);
        const cap = Math.min(1, m.column) * 0.62; // the pad's shape, turned over: 0.021 wide on top
        this.discs.setColorAt(n.disc, m.caps);
        this.set(this.discs, n.disc++, 0, top + CAP_H * Math.min(1, m.column), 0, this.flip, cap, Math.min(1, m.column), cap);
      }
      if (m.icon > 0.01) {
        // Turned around the column to face the camera.
        const camera = this.by.copy(f.camera).sub(this.at.copy(m.dir).multiplyScalar(m.ground)).applyQuaternion(this.turn.invert());
        const angle = Math.atan2(camera.x, camera.z) + f.ambient * 0.2 * Math.sin(f.t * 0.9 + m.phase);
        const bob = f.ambient * 0.003 * Math.sin((f.t * Math.PI * 2) / 3.2 + m.phase);
        const above = Math.atan2(camera.y, Math.hypot(camera.x, camera.z));
        this.turn.setFromAxisAngle(UP, angle);
        if (m.iconCategory === "culture") this.turn.multiply(this.lean.setFromAxisAngle(RIGHT, -above * STAR_LEAN));
        this.set(this.icons[m.iconCategory], iconCount[m.iconCategory]++, 0, top + CAP_H + ICON_ABOVE_CAP + bob, 0, this.turn, m.icon, m.icon, m.icon);
      }

      const ring = (p: number, grow: number, alpha: number) => {
        this.rings.setColorAt(n.ring, m.columns);
        this.ringAlpha.setX(n.ring, alpha);
        const s = 1 + p * grow;
        this.set(this.rings, n.ring++, 0, PAD_H + 0.001, 0, this.none, s, 1, s);
      };
      if (m.code === f.selected && f.fillMs !== null) {
        if (f.calm) ring(1, 1, (1 - f.fillMs / FILL_RING_MS) * 0.85);
        else {
          for (const after of FILL_RINGS_MS) {
            const p = (f.fillMs - after) / FILL_RING_MS;
            if (p >= 0 && p < 1) ring(EASE.glide(p), 3.4, (1 - p) * 0.85);
          }
          n.disc = this.sparks(n.disc, f.fillMs, top + CAP_H + 0.03);
        }
      }
      if (m.code === f.selected && f.ambient > 0)
        for (let j = 0; j < PARTS_PER_RING; j++) {
          const p = (f.t / 2.2 + j / PARTS_PER_RING) % 1;
          ring(p, 2.4, (1 - p) * 0.8 * f.ambient);
        }
      else if (f.ripple.p < 1 && f.ripple.codes.includes(m.code)) {
        // One ring. With reduced motion it keeps its size and only fades.
        if (f.calm) ring(1, 0.6, (1 - f.ripple.p) * 0.85);
        else ring(EASE.glide(f.ripple.p), 2.2, (1 - f.ripple.p) * 0.85);
      }
    }

    const draw = (mesh: THREE.InstancedMesh, count: number) => {
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    };
    draw(this.discs, n.disc);
    draw(this.columns, n.column);
    draw(this.rings, n.ring);
    draw(this.hits, n.hit);
    this.ringAlpha.needsUpdate = true;
    for (const c of CATEGORIES) draw(this.icons[c], iconCount[c]);
    return changing;
  }

  /** The marker under the pointer. */
  pick(ray: THREE.Raycaster): Marker | null {
    this.hits.updateWorldMatrix(true, false);
    const hit = ray.intersectObject(this.hits, false)[0];
    return hit?.instanceId === undefined ? null : this.hitMarkers[hit.instanceId];
  }
  /** Markers that can be picked now. */
  get pickable(): readonly Marker[] { return this.hitMarkers; }
}

/** The top of a marker in the planet's space, for its label and badge. */
export function markerTop(m: Marker, radiusPx: number, above: number, out: THREE.Vector3): THREE.Vector3 {
  return out.copy(m.dir).multiplyScalar(m.ground + (PAD_H + m.height * m.column + above) * zoomScale(radiusPx) * m.recede * m.hover * m.press);
}

const ringMaterial = () =>
  new THREE.ShaderMaterial({
    vertexShader: "attribute float aAlpha; varying vec4 vC; void main(){ vC = vec4(instanceColor, aAlpha); gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }",
    fragmentShader: "varying vec4 vC; void main(){ gl_FragColor = vC;\n#include <colorspace_fragment>\n}",
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
  });
