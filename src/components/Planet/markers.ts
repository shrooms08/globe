// Country markers, ported from design/globe-planet.js (makeMats / makeIcon / makeMarker) per markerSpec:
// pad (two stacked hex prisms), tapered hex column, cream icon with one category-coloured detail,
// invisible hit cylinder. The "other" category (tech, crypto, mentions) gets a small hex gem.
//
// Markers are animatable so category filters can change them smoothly: the column and hit target are
// unit-height meshes scaled in Y, colours live on per-marker materials and are blended, the icon swaps
// with a quick shrink/grow, and the anchor can slide (nudge at maximum zoom).

import * as THREE from "three";
import { theme, type MarkerCategory } from "@/theme";

export const PAD_OUTER_RADIUS = 0.038; // bottom radius of the outer pad prism
export const ANCHOR_RADIUS = 1.012;
const D = Math.PI / 180;
const PAD_DARKEN = -0.18; // outer pad: category colour at -18% lightness
const EASE_TAU = 0.075; // s; about 95% of a change within ~225 ms, settled by ~300 ms
const ICON_SWAP_S = 0.15; // shrink, then grow, each half of the swap

/** Column height: 0.04 + 0.20 * sqrt(volume / largest volume). */
export const columnHeight = (volume: number, maxVolume: number) => 0.04 + 0.2 * Math.sqrt(maxVolume > 0 ? volume / maxVolume : 0);

/** Same lat/lng -> vector mapping as the design (lon 0 on +X, north on +Y). */
export const ll2v = (lat: number, lon: number, r = 1) =>
  new THREE.Vector3(Math.cos(lat * D) * Math.cos(lon * D) * r, Math.sin(lat * D) * r, -Math.cos(lat * D) * Math.sin(lon * D) * r);

const std = (color: THREE.ColorRepresentation) =>
  new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, metalness: 0 });
const darkOf = (cat: MarkerCategory) => new THREE.Color(theme.category[cat]).offsetHSL(0, 0, PAD_DARKEN);

export type Materials = {
  icon: THREE.MeshStandardMaterial;
  accent: Record<MarkerCategory, THREE.MeshStandardMaterial>; // icon details
  hit: THREE.MeshBasicMaterial;
  leader: THREE.LineBasicMaterial;
};

export function makeMaterials(): Materials {
  const accent = {} as Materials["accent"];
  for (const k of Object.keys(theme.category) as MarkerCategory[]) accent[k] = std(theme.category[k]);
  return {
    icon: std(theme.planet.markerIcon),
    accent,
    hit: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }),
    // Drawn on top of the terrain (land is raised up to ~1.058), and hidden when facing away (see stepMarker).
    leader: new THREE.LineBasicMaterial({ color: theme.planet.leaderLine, transparent: true, opacity: 0.85, depthTest: false }),
  };
}

function makeIcon(cat: MarkerCategory, mats: Materials): THREE.Group {
  const g = new THREE.Group();
  const cream = mats.icon;
  const acc = mats.accent[cat];
  const M = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(geo, mat);
    o.position.set(x, y, z);
    g.add(o);
    return o;
  };
  if (cat === "politics") {
    // ballot box + card
    M(new THREE.BoxGeometry(0.05, 0.036, 0.036), cream);
    M(new THREE.BoxGeometry(0.03, 0.03, 0.005), acc, 0, 0.026, 0);
  } else if (cat === "sports") {
    M(new THREE.IcosahedronGeometry(0.027, 1), cream); // ball
  } else if (cat === "weather") {
    // cloud
    M(new THREE.IcosahedronGeometry(0.022, 1), cream, 0, 0.007, 0);
    M(new THREE.IcosahedronGeometry(0.016, 1), cream, -0.023, -0.002, 0);
    M(new THREE.IcosahedronGeometry(0.017, 1), cream, 0.023, -0.001, 0);
  } else if (cat === "economics") {
    // coin on edge with a coloured bar
    M(new THREE.CylinderGeometry(0.027, 0.027, 0.01, 10), cream).rotation.x = Math.PI / 2;
    M(new THREE.BoxGeometry(0.007, 0.028, 0.013), acc);
  } else if (cat === "culture") {
    // 5-point star
    const s = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.013 : 0.031;
      const a = Math.PI / 2 + (i * Math.PI) / 5;
      if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: false });
    geo.center();
    M(geo, cream);
  } else if (cat === "esports") {
    // joystick: base, stick, knob
    M(new THREE.BoxGeometry(0.05, 0.014, 0.034), cream, 0, -0.012, 0);
    M(new THREE.CylinderGeometry(0.004, 0.004, 0.028, 6), cream, 0, 0.006, 0);
    M(new THREE.IcosahedronGeometry(0.012, 0), acc, 0, 0.022, 0);
  } else {
    // other: small hex gem (hexagonal bipyramid) in cream with a category-coloured girdle
    M(new THREE.ConeGeometry(0.022, 0.018, 6), cream, 0, 0.012, 0);
    M(new THREE.ConeGeometry(0.022, 0.03, 6).rotateX(Math.PI), cream, 0, -0.018, 0);
    M(new THREE.CylinderGeometry(0.023, 0.023, 0.006, 6), acc, 0, 0, 0);
  }
  return g;
}

/** Per-country numbers for one view (All, or one category). */
export type MarkerView = { category: MarkerCategory; events: number; volume24hUsd: number };

export type MarkerData = {
  code: string;
  name: string;
  lat: number; // anchor (after overrides)
  lng: number;
  all: MarkerView; // the All view: largest category, all events and volume
  byCategory: Partial<Record<MarkerCategory, { events: number; volume24hUsd: number }>>;
};

export type Marker = MarkerData & {
  root: THREE.Group; // positioned at the (possibly nudged) anchor, +Y along the surface normal
  inner: THREE.Group; // marker scale (zoom, mobile) x show
  column: THREE.Mesh;
  hit: THREE.Mesh;
  iconHolder: THREE.Group;
  icons: Partial<Record<MarkerCategory, THREE.Group>>;
  iconCat: MarkerCategory;
  iconScale: number;
  mats: { padOuter: THREE.MeshStandardMaterial; padInner: THREE.MeshStandardMaterial; column: THREE.MeshStandardMaterial };
  leader: THREE.Line; // shown only while nudged
  rings: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>[]; // two hex rings, pulse while selected
  focus: number; // eased scale: 0.7 while another country is selected, else 1
  trueNormal: THREE.Vector3; // unit direction of the true anchor
  normal: THREE.Vector3; // current (eased) anchor direction
  targetNormal: THREE.Vector3; // where the nudge rule wants it
  // current view (what the label shows and declutter uses)
  view: MarkerView;
  inFilter: boolean;
  declutterVisible: boolean;
  // animated values
  height: number;
  targetHeight: number;
  show: number; // 0..1
  k: number; // hover scale
};

const UP = new THREE.Vector3(0, 1, 0);

export function makeMarker(d: MarkerData, maxVolume: number, mats: Materials): Marker {
  const root = new THREE.Group();
  const inner = new THREE.Group();
  root.add(inner);
  const cat = d.all.category;
  const padOuter = std(darkOf(cat));
  const padInner = std(theme.category[cat]);
  const columnMat = std(theme.category[cat]);

  const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.034, PAD_OUTER_RADIUS, 0.014, 6), padOuter);
  pad.position.y = 0.002;
  inner.add(pad);
  const pad2 = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.018, 6), padInner);
  pad2.position.y = 0.004;
  inner.add(pad2);
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.014, 1, 6).translate(0, 0.5, 0), columnMat);
  column.position.y = 0.008;
  inner.add(column);
  const iconHolder = new THREE.Group();
  inner.add(iconHolder);
  const icon = makeIcon(cat, mats);
  iconHolder.add(icon);
  const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1, 8).translate(0, 0.5, 0), mats.hit);
  inner.add(hit);

  const trueNormal = ll2v(d.lat, d.lng).normalize();
  const leaderGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const leader = new THREE.Line(leaderGeo, mats.leader);
  leader.visible = false;
  leader.frustumCulled = false;
  leader.renderOrder = 10;

  // Selected state (markerSpec): two hex rings, RingGeometry 0.036–0.046, 6 segments, pulsing outward.
  const rings = [0, 1].map(() => {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.036, 0.046, 6),
      new THREE.MeshBasicMaterial({ color: theme.category[cat], transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.012;
    ring.visible = false;
    inner.add(ring);
    return ring;
  });

  const height = columnHeight(d.all.volume24hUsd, maxVolume);
  const m: Marker = {
    ...d,
    root, inner, column, hit, iconHolder,
    icons: { [cat]: icon }, iconCat: cat, iconScale: 1,
    mats: { padOuter, padInner, column: columnMat },
    leader,
    rings,
    focus: 1,
    trueNormal,
    normal: trueNormal.clone(),
    targetNormal: trueNormal.clone(),
    view: { ...d.all },
    inFilter: true,
    declutterVisible: true,
    height,
    targetHeight: height,
    show: 1,
    k: 1,
  };
  hit.userData.marker = m;
  applyGeometry(m);
  return m;
}

/** Top of the label anchor above the pad, in marker space. */
export const labelTop = (m: Marker) => m.height + 0.008 + 0.068;

function applyGeometry(m: Marker) {
  m.column.scale.y = m.height;
  m.hit.scale.y = m.height + 0.09;
  m.root.position.copy(m.normal).multiplyScalar(ANCHOR_RADIUS);
  m.root.quaternion.setFromUnitVectors(UP, m.normal);
}

/** Selected-state rings: pulse outward every `period` seconds (2.2 s per markerSpec), or hide. */
export function stepRings(m: Marker, t: number, selected: boolean, period = 2.2) {
  m.rings.forEach((r, j) => {
    r.visible = selected;
    if (!selected) return;
    const p = (t / period + j * 0.5) % 1;
    r.scale.setScalar(1 + p * 2.4);
    r.material.opacity = (1 - p) * 0.85;
  });
}

/** One ripple, p from 0 to 1: both rings run outward once, the second a little behind. */
export function stepRipple(m: Marker, p: number) {
  m.rings.forEach((r, j) => {
    const q = Math.min(1, Math.max(0, p * 1.25 - j * 0.25));
    r.visible = q > 0 && q < 1;
    r.scale.setScalar(1 + q * 3.2);
    r.material.opacity = (1 - q) * 0.9;
  });
}

/**
 * Point a marker at a new view (All or a category). Animated by stepMarker.
 * keepVisible: the selected country stays on the planet even when it has nothing in the category.
 */
export function setMarkerView(m: Marker, view: MarkerView | null, maxVolume: number, keepVisible = false) {
  m.inFilter = (view !== null && view.events > 0) || keepVisible;
  if (!view || view.events === 0) return; // keep the last look (fading out, or pinned while selected)
  m.view = view;
  m.targetHeight = columnHeight(view.volume24hUsd, maxVolume);
}

const CAT_COLOR = {} as Record<MarkerCategory, { main: THREE.Color; dark: THREE.Color }>;
for (const k of Object.keys(theme.category) as MarkerCategory[]) CAT_COLOR[k] = { main: new THREE.Color(theme.category[k]), dark: darkOf(k) };

const LEADER_RADIUS = 1.03; // just above typical land (1.014–1.026)

/**
 * Advance a marker's animation by dt seconds (frame-rate independent easing).
 * frontFacing: whether the marker's true position faces the camera (leader lines draw over the terrain,
 * so they must be hidden on the far side).
 */
export function stepMarker(m: Marker, dt: number, mats: Materials, t: number, index: number, frontFacing = true): void {
  const a = 1 - Math.exp(-dt / EASE_TAU);
  const visible = m.inFilter && m.declutterVisible;
  m.show += ((visible ? 1 : 0) - m.show) * a;
  m.height += (m.targetHeight - m.height) * a;

  // Colour blend toward the view's category.
  const target = CAT_COLOR[m.view.category];
  m.mats.padInner.color.lerp(target.main, a);
  m.mats.column.color.lerp(target.main, a);
  m.mats.padOuter.color.lerp(target.dark, a);
  for (const r of m.rings) r.material.color.lerp(target.main, a);

  // Icon swap: shrink the old icon, swap, grow the new one.
  if (m.iconCat !== m.view.category) {
    m.iconScale -= dt / ICON_SWAP_S;
    if (m.iconScale <= 0) {
      m.iconScale = 0;
      m.iconHolder.remove(m.icons[m.iconCat]!);
      const next = m.icons[m.view.category] ?? (m.icons[m.view.category] = makeIcon(m.view.category, mats));
      m.iconHolder.add(next);
      m.iconCat = m.view.category;
    }
  } else if (m.iconScale < 1) m.iconScale = Math.min(1, m.iconScale + dt / ICON_SWAP_S);
  m.iconHolder.scale.setScalar(Math.max(0.001, m.iconScale));
  m.iconHolder.rotation.y = t * 0.8 + index * 1.3; // spin 0.8 rad/s
  m.iconHolder.position.y = m.height + 0.008 + 0.03 + Math.sin(t * 2 + index) * 0.004; // bob +-0.004 at 2 rad/s

  // Anchor slide (nudge) and leader line from the pad to the true position.
  m.normal.lerp(m.targetNormal, a).normalize();
  applyGeometry(m);
  const offset = m.normal.distanceTo(m.trueNormal);
  m.leader.visible = m.show > 0.01 && offset > 1e-4 && frontFacing;
  if (m.leader.visible) {
    const p = m.leader.geometry.attributes.position as THREE.BufferAttribute;
    const r = LEADER_RADIUS;
    p.setXYZ(0, m.trueNormal.x * r, m.trueNormal.y * r, m.trueNormal.z * r);
    p.setXYZ(1, m.normal.x * r, m.normal.y * r, m.normal.z * r);
    p.needsUpdate = true;
  }
}
