// The motion spec's curves and a small tween list for the planet (design/premium/spec.json: easings, motionGroups).
// The same curves are CSS variables in globals.css.

type Ease = (x: number) => number;

function bezier(x1: number, y1: number, x2: number, y2: number): Ease {
  const at = (a: number, b: number, t: number) => ((1 - 3 * b + 3 * a) * t + (3 * b - 6 * a)) * t * t + 3 * a * t;
  return (x) => {
    if (x <= 0 || x >= 1) return Math.min(1, Math.max(0, x));
    let lo = 0;
    let hi = 1;
    let t = x;
    for (let i = 0; i < 20; i++) {
      if (at(x1, x2, t) < x) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return at(y1, y2, t);
  };
}
export const EASE = {
  glide: bezier(0.22, 1, 0.36, 1), // things that enter or settle
  swing: bezier(0.65, 0, 0.35, 1), // the camera
  pop: bezier(0.34, 1.56, 0.64, 1), // things that grow
  exit: bezier(0.55, 0, 1, 0.45), // things that leave
  sheet: bezier(0.32, 0.72, 0, 1), // the mobile sheet, and the planet following it
  ramp: bezier(0.5, 0, 0.75, 0), // turning starts again
  linear: (x: number) => x,
};

/** [to, ms, ease] */
export type Step = [number, number, Ease];
type Tween = { from: number | null; to: number; ms: number; ease: Ease; t: number };
type Numbers = Record<string, number>;

export class Tweens {
  private active = new Map<object, Map<string, Tween[]>>();

  /** Move a number there after a delay, replacing whatever it was doing. 0 ms: at once. */
  to<T extends object>(of: T, key: keyof T & string, to: number, ms: number, ease: Ease = EASE.glide, delay = 0) {
    this.drop(of, key);
    if (ms <= 0 && delay <= 0) (of as Numbers)[key] = to;
    else this.add(of, key, [{ from: null, to, ms, ease, t: -delay }]);
  }
  /** One after the other. */
  steps<T extends object>(of: T, key: keyof T & string, steps: Step[]) {
    this.add(of, key, steps.map(([to, ms, ease]) => ({ from: null, to, ms, ease, t: 0 })));
  }
  private add(of: object, key: string, chain: Tween[]) {
    if (!this.active.has(of)) this.active.set(of, new Map());
    this.active.get(of)!.set(key, chain);
  }
  drop(of: object, ...keys: string[]) {
    const mine = this.active.get(of);
    for (const k of keys) mine?.delete(k);
    if (mine?.size === 0) this.active.delete(of);
  }
  has(of: object, key: string) { return !!this.active.get(of)?.has(key); }
  get busy() { return this.active.size > 0; }

  step(ms: number) {
    for (const [of, mine] of this.active) {
      for (const [key, chain] of mine) {
        let left = ms;
        while (chain.length) {
          const x = chain[0];
          x.t += left;
          if (x.t < 0) break;
          x.from ??= (of as Numbers)[key];
          if (x.t < x.ms) {
            (of as Numbers)[key] = x.from + (x.to - x.from) * x.ease(x.t / x.ms);
            break;
          }
          (of as Numbers)[key] = x.to;
          left = x.t - x.ms;
          chain.shift();
        }
        if (!chain.length) this.drop(of, key);
      }
    }
  }
}
