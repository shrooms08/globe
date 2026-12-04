// The planet's geometry, baked by scripts/bake-planet.ts (which also describes the file).

import * as THREE from "three";

/** Icosahedron detail: 21,780 faces on desktop, 10,580 on phones. */
export const DETAIL = { desktop: 32, phone: 22 } as const;
/** Coordinates are stored as whole numbers up to this far from the centre. */
export const RANGE = 1.1;

export type World = {
  geometry: THREE.BufferGeometry;
  /** 1 on the tinted country's faces, 0 elsewhere. */
  tint: THREE.BufferAttribute;
  /** Mark one country's faces (ISO 3166-1 numeric id), or none. True when it has any. */
  setTinted: (id: string | null) => boolean;
  /** How far the ground is from the centre in this direction. */
  groundAt: (dir: THREE.Vector3) => number;
};

// Written out, so the bundler finds the files and gives them hashed names.
const FILES = {
  desktop: () => new URL("./baked/planet-32.bin.gz", import.meta.url),
  phone: () => new URL("./baked/planet-22.bin.gz", import.meta.url),
};

async function unpack(res: Response): Promise<ArrayBuffer> {
  const body = await res.arrayBuffer();
  const [a, b] = new Uint8Array(body, 0, 2);
  if (a !== 0x1f || b !== 0x8b) return body; // a server in between already unpacked it
  return new Response(new Blob([body]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
}

export async function loadWorld(size: keyof typeof DETAIL): Promise<World> {
  const res = await fetch(FILES[size]());
  if (!res.ok) throw new Error(`planet data: HTTP ${res.status}`);
  return readWorld(await unpack(res));
}

/** From a baked file's unpacked bytes. The server's share images use it too. */
export function readWorld(data: ArrayBuffer): World {
  const [V, F, idBytes] = new Uint32Array(data, 0, 3);
  let at = 12;
  const ids = JSON.parse(new TextDecoder().decode(new Uint8Array(data, at, idBytes))) as (string | null)[];
  const xyz = new Int16Array(data, (at += idBytes), V * 3);
  const index = new Uint16Array(data, (at += V * 6), F * 3);
  const colour = new Uint8Array(data, (at += F * 6), F * 3);
  const country = new Uint8Array(data, at + F * 3, F);

  for (const a of [xyz, index]) for (let i = 3; i < a.length; i++) a[i] += a[i - 3];

  // One colour per face needs separate triangles.
  const c = new THREE.Color();
  const linear = Float32Array.from({ length: 256 }, (_, i) => c.setScalar(i / 255).convertSRGBToLinear().r);
  const position = new Float32Array(F * 9);
  const color = new Float32Array(F * 9);
  for (let i = 0; i < F * 3; i++)
    for (let k = 0; k < 3; k++) {
      position[i * 3 + k] = (xyz[index[i] * 3 + k] / 32767) * RANGE;
      color[i * 3 + k] = linear[colour[Math.floor(i / 3) * 3 + k]];
    }
  const tint = new THREE.BufferAttribute(new Uint8Array(F * 3), 1);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(color, 3));
  geometry.setAttribute("aTint", tint);

  const setTinted = (id: string | null) => {
    const want = id === null ? -1 : ids.indexOf(id);
    let any = false;
    for (let f = 0; f < F; f++) {
      const on = country[f] === want;
      any ||= on;
      tint.array.fill(on ? 1 : 0, f * 3, f * 3 + 3);
    }
    tint.needsUpdate = true;
    return any;
  };

  const groundAt = (dir: THREE.Vector3) => {
    // The face whose middle points most nearly this way, then where the line meets its plane.
    let best = 0;
    let most = -Infinity;
    for (let f = 0; f < F; f++) {
      const i = f * 9;
      const x = position[i] + position[i + 3] + position[i + 6];
      const y = position[i + 1] + position[i + 4] + position[i + 7];
      const z = position[i + 2] + position[i + 5] + position[i + 8];
      const dot = (x * dir.x + y * dir.y + z * dir.z) / Math.sqrt(x * x + y * y + z * z);
      if (dot > most) { most = dot; best = f; }
    }
    const [a, b, c] = [0, 3, 6].map((k) => new THREE.Vector3().fromArray(position, best * 9 + k));
    const normal = b.sub(a).cross(c.sub(a));
    return a.dot(normal) / dir.dot(normal);
  };
  return { geometry, tint, setTinted, groundAt };
}
