// Declutter: when two markers' pads overlap on screen, show the one with more 24h volume and hide the other.
// At maximum zoom nothing is hidden: the smaller-volume marker is nudged sideways just enough to clear,
// and a thin leader line is drawn from its pad to its true position.
//
// Pads are measured face-on (as if each pair were at the centre of the disc): on screen, the distance
// between two anchors is chord * radiusPx and each pad covers PAD_OUTER_RADIUS * markerScale * radiusPx, so
// the test is independent of the current spin. That keeps markers from popping in and out while the
// planet turns. Markers shrink relative to the planet as the player zooms in (see markerScaleForZoom), so
// pads separate and hidden markers reappear.

import * as THREE from "three";
import { ANCHOR_RADIUS, PAD_OUTER_RADIUS } from "./markers";

/** Marker scale relative to the planet at a given zoom (1 = home). Zooming in shrinks markers relative to the planet. */
export const markerScaleForZoom = (zoom: number) => Math.min(1.25, Math.max(0.3, Math.pow(1 / zoom, 0.75)));

type Item = { code: string; volume: number; normal: THREE.Vector3 };
export type Layout = { hidden: Set<string>; nudged: Map<string, THREE.Vector3> };

const order = (items: Item[], pinned: string | null) =>
  [...items].sort((a, b) => Number(b.code === pinned) - Number(a.code === pinned) || b.volume - a.volume || a.code.localeCompare(b.code));

/**
 * Greedy by volume, highest first (a pinned code, the selected country, always goes first and is never
 * hidden or moved). Without nudge: a marker whose pad overlaps an already-placed pad is hidden. With nudge:
 * it is moved along the surface, directly away from the pad it clashes with, to the nearest clear spot
 * (repeated until it clears every placed pad).
 */
export function layoutMarkers(items: Item[], markerScale: number, nudge: boolean, pinned: string | null = null): Layout {
  const minChord = (2 * PAD_OUTER_RADIUS * markerScale) / ANCHOR_RADIUS; // both pads, in unit-sphere chord
  const minAngle = 2 * Math.asin(Math.min(1, minChord / 2)) * 1.002; // tiny margin so pads just clear
  const placed: THREE.Vector3[] = [];
  const hidden = new Set<string>();
  const nudged = new Map<string, THREE.Vector3>();
  const tangent = new THREE.Vector3();
  for (const it of order(items, pinned)) {
    const p = it.normal.clone();
    let clash = placed.find((q) => p.distanceTo(q) < minChord);
    if (clash && !nudge) {
      hidden.add(it.code);
      continue;
    }
    for (let iter = 0; clash && iter < 40; iter++) {
      // Direction away from the clashing pad, in the tangent plane at the clashing pad.
      tangent.copy(p).sub(clash).addScaledVector(clash, -p.clone().sub(clash).dot(clash));
      if (tangent.lengthSq() < 1e-12) tangent.set(0, 1, 0).cross(clash); // identical points: push east
      if (tangent.lengthSq() < 1e-12) tangent.set(1, 0, 0);
      tangent.normalize();
      p.copy(clash).multiplyScalar(Math.cos(minAngle)).addScaledVector(tangent, Math.sin(minAngle)).normalize();
      clash = placed.find((q) => p.distanceTo(q) < minChord);
    }
    if (p.distanceTo(it.normal) > 1e-6) nudged.set(it.code, p);
    placed.push(p);
  }
  return { hidden, nudged };
}
