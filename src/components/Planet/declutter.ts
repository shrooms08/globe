// Declutter: when two markers' pads overlap on screen, show the one with more 24h volume and hide the other.
//
// Pads are measured face-on (as if each pair were at the centre of the disc): on screen, the distance
// between two anchors is chord * radiusPx and each pad covers PAD_OUTER_RADIUS * markerScale * radiusPx, so
// the test is independent of the current spin. That keeps markers from popping in and out while the
// planet turns. Markers shrink relative to the planet as the player zooms in (see markerScaleForZoom), so
// pads separate and hidden markers reappear.

import { ANCHOR_RADIUS, PAD_OUTER_RADIUS, type Marker } from "./markers";

/** Marker scale relative to the planet at a given zoom (1 = home). Zooming in shrinks markers relative to the planet. */
export const markerScaleForZoom = (zoom: number) => Math.min(1.25, Math.max(0.3, Math.pow(1 / zoom, 0.75)));

/** Returns the set of marker codes hidden at this marker scale. Greedy by volume, highest first. */
export function hiddenCodes(markers: Pick<Marker, "code" | "volume24hUsd" | "normal">[], markerScale: number): Set<string> {
  const minDist = 2 * PAD_OUTER_RADIUS * markerScale; // pad circumradius, both pads
  const order = [...markers].sort((a, b) => b.volume24hUsd - a.volume24hUsd || a.code.localeCompare(b.code));
  const shown: typeof order = [];
  const hidden = new Set<string>();
  for (const m of order) {
    const clash = shown.some((s) => s.normal.distanceTo(m.normal) * ANCHOR_RADIUS < minDist);
    if (clash) hidden.add(m.code);
    else shown.push(m);
  }
  return hidden;
}
