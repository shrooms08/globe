// Crowding: a marker within 44 px of a busier one folds into it. Measured as if the pair faced the camera, so markers
// don't fold and unfold while the planet turns, only when its size on screen changes.

import type { Vector3 } from "three";

export const FOLD_PX = 44;

type Item = { code: string; volume: number; dir: Vector3 };

/** True when two places are still one spot on screen, with a planet of this radius. */
const isFolded = (a: Vector3, b: Vector3, radiusPx: number) => a.angleTo(b) < FOLD_PX / radiusPx;

/** Each unfolded marker's code with the codes folded into it. The pinned one (the open country) is never folded. */
export function cluster(items: Item[], radiusPx: number, pinned: string | null): Map<string, string[]> {
  const order = [...items].sort((a, b) => Number(b.code === pinned) - Number(a.code === pinned) || b.volume - a.volume || a.code.localeCompare(b.code));
  const leaders: Item[] = [];
  const out = new Map<string, string[]>();
  for (const m of order) {
    const leader = leaders.find((l) => isFolded(l.dir, m.dir, radiusPx));
    if (leader) out.get(leader.code)!.push(m.code);
    else {
      leaders.push(m);
      out.set(m.code, []);
    }
  }
  return out;
}

/** The first of these planet sizes at which something leaves the cluster, or null. */
export const splitsAt = (leader: Vector3, members: Vector3[], radii: number[]) =>
  radii.find((r) => members.some((m) => !isFolded(leader, m, r))) ?? null;
