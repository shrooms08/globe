// Natural Earth 110m country shapes (world-atlas) with a colour index per country such that
// neighbouring countries get different land tones (greedy graph colouring on shared borders).

import { feature, neighbors } from "topojson-client";
import type { Feature, Geometry } from "geojson";
import type { GeometryCollection, Topology } from "topojson-specification";
import countries110m from "world-atlas/countries-110m.json";

export type LandFeature = Feature<Geometry, { name: string }> & { colorIndex: number };

export function loadLand(paletteSize: number): LandFeature[] {
  const topo = countries110m as unknown as Topology<{ countries: GeometryCollection<{ name: string }> }>;
  const geoms = topo.objects.countries.geometries;
  const adj = neighbors(geoms as any);
  const fc = feature(topo, topo.objects.countries);
  const colors: number[] = new Array(geoms.length).fill(-1);

  // Colour the most-connected countries first; start each search at a name-derived offset for variety.
  const order = geoms.map((_, i) => i).sort((a, b) => adj[b].length - adj[a].length || a - b);
  for (const i of order) {
    const used = new Set(adj[i].map((j) => colors[j]));
    const name = String((geoms[i].properties as { name?: string } | undefined)?.name ?? i);
    let h = 0;
    for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    let pick = h % paletteSize;
    for (let k = 0; k < paletteSize; k++) {
      const c = (h + k) % paletteSize;
      if (!used.has(c)) { pick = c; break; }
    }
    colors[i] = pick;
  }
  return fc.features.map((f, i) => Object.assign(f as Feature<Geometry, { name: string }>, { colorIndex: colors[i] }));
}
