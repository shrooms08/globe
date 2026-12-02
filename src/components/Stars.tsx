// Sparse field of small stars behind the globe. Deterministic positions, so server and client match.
import { theme } from "@/theme";

const STAR_COUNT = 140;

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(7);
const STARS = Array.from({ length: STAR_COUNT }, () => ({
  x: (rand() * 100).toFixed(2),
  y: (rand() * 100).toFixed(2),
  r: (0.5 + rand() * 0.9).toFixed(2),
  o: (0.35 + rand() * 0.6).toFixed(2),
}));

export default function Stars() {
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
      {STARS.map((s, i) => (
        <circle key={i} cx={`${s.x}%`} cy={`${s.y}%`} r={s.r} fill={theme.background.star} opacity={s.o} />
      ))}
    </svg>
  );
}
