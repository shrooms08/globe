// Country markers, ported from design/globe-planet.js (makeMats / makeIcon / makeMarker) per markerSpec:
// pad (two stacked hex prisms), tapered hex column, cream icon with one category-coloured detail,
// invisible hit cylinder. The "other" category (tech, crypto, mentions) gets a small hex gem.

import * as THREE from "three";
import { theme, type MarkerCategory } from "@/theme";

export const PAD_OUTER_RADIUS = 0.038; // bottom radius of the outer pad prism
export const ANCHOR_RADIUS = 1.012;
const D = Math.PI / 180;

/** Column height: 0.04 + 0.20 * sqrt(volume / largest volume). */
export const columnHeight = (volume: number, maxVolume: number) => 0.04 + 0.2 * Math.sqrt(maxVolume > 0 ? volume / maxVolume : 0);

/** Same lat/lng -> vector mapping as the design (lon 0 on +X, north on +Y). */
export const ll2v = (lat: number, lon: number, r = 1) =>
  new THREE.Vector3(Math.cos(lat * D) * Math.cos(lon * D) * r, Math.sin(lat * D) * r, -Math.cos(lat * D) * Math.sin(lon * D) * r);

const std = (color: THREE.ColorRepresentation) =>
  new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, metalness: 0 });

export type Materials = {
  icon: THREE.MeshStandardMaterial;
  cat: Record<MarkerCategory, THREE.MeshStandardMaterial>;
  dark: Record<MarkerCategory, THREE.MeshStandardMaterial>;
  hit: THREE.MeshBasicMaterial;
};

export function makeMaterials(): Materials {
  const cat = {} as Materials["cat"];
  const dark = {} as Materials["dark"];
  for (const k of Object.keys(theme.category) as MarkerCategory[]) {
    cat[k] = std(theme.category[k]);
    dark[k] = std(new THREE.Color(theme.category[k]).offsetHSL(0, 0, -0.18)); // pad: category colour at -18% lightness
  }
  const hit = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });
  return { icon: std(theme.planet.markerIcon), cat, dark, hit };
}

function makeIcon(cat: MarkerCategory, mats: Materials): THREE.Group {
  const g = new THREE.Group();
  const cream = mats.icon;
  const acc = mats.cat[cat];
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

export type MarkerData = {
  code: string;
  name: string;
  lat: number;
  lng: number;
  volume24hUsd: number;
  activeEvents: number;
  category: MarkerCategory;
};

export type Marker = MarkerData & {
  root: THREE.Group; // positioned at the anchor, +Y along the surface normal
  inner: THREE.Group; // scaled (declutter/zoom), and per-marker hover scale on root
  icon: THREE.Group;
  iconY: number;
  hit: THREE.Mesh;
  top: number; // local height of the label anchor above the pad
  height: number; // column height
  normal: THREE.Vector3; // unit anchor direction in planet space
  k: number; // current hover scale
  show: number; // current visibility (0..1, eased)
  visible: boolean; // declutter decision
};

export function makeMarker(d: MarkerData, maxVolume: number, mats: Materials): Marker {
  const root = new THREE.Group();
  const inner = new THREE.Group();
  root.add(inner);
  const hgt = columnHeight(d.volume24hUsd, maxVolume);
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.034, PAD_OUTER_RADIUS, 0.014, 6), mats.dark[d.category]);
  pad.position.y = 0.002;
  inner.add(pad);
  const pad2 = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.018, 6), mats.cat[d.category]);
  pad2.position.y = 0.004;
  inner.add(pad2);
  const colG = new THREE.CylinderGeometry(0.01, 0.014, hgt, 6);
  colG.translate(0, hgt / 2 + 0.008, 0);
  inner.add(new THREE.Mesh(colG, mats.cat[d.category]));
  const icon = makeIcon(d.category, mats);
  const iconY = hgt + 0.008 + 0.03;
  icon.position.y = iconY;
  inner.add(icon);
  const hitG = new THREE.CylinderGeometry(0.06, 0.06, hgt + 0.09, 8);
  hitG.translate(0, (hgt + 0.09) / 2, 0);
  const hit = new THREE.Mesh(hitG, mats.hit);
  inner.add(hit);

  const normal = ll2v(d.lat, d.lng).normalize();
  root.position.copy(normal).multiplyScalar(ANCHOR_RADIUS);
  root.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);

  const m: Marker = {
    ...d, root, inner, icon, iconY, hit, top: hgt + 0.008 + 0.068, height: hgt, normal, k: 1, show: 1, visible: true,
  };
  hit.userData.marker = m;
  return m;
}
