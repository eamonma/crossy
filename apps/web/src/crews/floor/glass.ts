// The crystal's shape, and what a piece of glass of that shape does with light. Pure.
//
// It is a straight wall and a shallow dome over that, on a flat foot. A dome alone keeps the light it gathers
// under itself; the wall is what lets the sun out on the far side as a bright line with its colours at the end.
import { add, dot, times, unit } from "./math";
import type { V3 } from "./math";

/** How high the wall goes and how high the dome, where the foot's radius is 1. */
export const WALL = 0.85;
export const HIGH = 1.1;
/** The ball the dome is cut from. */
export const CAP = (() => {
  const c = HIGH - WALL;
  const r = (1 + c * c) / (2 * c);
  return { r, z: HIGH - r };
})();

/** The middle of what is held is this far over its foot, and it is turned about that. */
export const MIDDLE = HIGH * 0.42;

/** Pixels a side of the picture below. */
export const CAUSTIC = 384;
/** How far the picture goes, in the crystal's own radii. */
export const ACROSS = 7;
/** Glass, a little exaggerated: this is a picture of crystal. */
const BENDS = [1.445, 1.49, 1.54] as const;

function refract(d: V3, n: V3, eta: number): V3 | null {
  const c = -dot(n, d);
  const k = 1 - eta * eta * (1 - c * c);
  return k < 0 ? null : add(times(d, eta), n, eta * c - Math.sqrt(k));
}
/** Where light meets the outside, and which way that faces. */
function comesIn(o: V3, d: V3): readonly [V3, V3] | null {
  const a = d[0] ** 2 + d[1] ** 2;
  const b = o[0] * d[0] + o[1] * d[1];
  const q = b * b - a * (o[0] ** 2 + o[1] ** 2 - 1);
  if (q > 0) {
    const p = add(o, d, (-b - Math.sqrt(q)) / a);
    if (p[2] >= 0 && p[2] <= WALL) return [p, [p[0], p[1], 0]];
  }
  const m = add(o, [0, 0, CAP.z], -1);
  const h = dot(m, d);
  const k = h * h - dot(m, m) + CAP.r ** 2;
  if (k <= 0) return null;
  const p = add(o, d, -h - Math.sqrt(k));
  return p[2] < WALL ? null : [p, unit(add(p, [0, 0, CAP.z], -1))];
}
/** Where it leaves from inside: how far on, and which way the glass faces there; none is the foot. */
function goesOut(p: V3, d: V3): readonly [number, V3 | null] {
  const foot = d[2] < 0 ? -p[2] / d[2] : 1e9;
  let far = 1e9;
  let face: V3 | null = null;
  const a = d[0] ** 2 + d[1] ** 2;
  if (a > 1e-9) {
    const b = p[0] * d[0] + p[1] * d[1];
    const q = b * b - a * (p[0] ** 2 + p[1] ** 2 - 1);
    const t = q < 0 ? 1e9 : (-b + Math.sqrt(q)) / a;
    const e = add(p, d, t);
    if (t > 1e-4 && e[2] <= WALL) [far, face] = [t, [-e[0], -e[1], 0]];
  }
  const m = add(p, [0, 0, CAP.z], -1);
  const h = dot(m, d);
  const t = -h + Math.sqrt(Math.max(0, h * h - dot(m, m) + CAP.r ** 2));
  const e = add(p, d, t);
  if (t > 1e-4 && t < far && e[2] >= WALL)
    [far, face] = [t, times(unit(add(e, [0, 0, CAP.z], -1)), -1)];
  return foot < far ? [foot, null] : [far, face];
}

/**
 * The light the crystal gathers on the floor beside it, worked out once by sending light through it: what it
 * keeps from the floor, and where that light comes down instead, red, green and blue a little apart. A
 * quarter is the light there is with no crystal, so that four times as much can be told. Nothing is added to
 * what the shape does.
 */
export function caustic(sun: V3): Uint8Array {
  const size = CAUSTIC;
  const kept = new Float32Array(size * size);
  const came = [0, 1, 2].map(() => new Float32Array(size * size));
  const d = times(sun, -1);
  const side = unit([-d[1], d[0], 0]);
  const up: V3 = [
    side[1] * d[2] - side[2] * d[1],
    side[2] * d[0] - side[0] * d[2],
    side[0] * d[1] - side[1] * d[0],
  ];
  const n = 620;
  const step = 2.8 / n;
  const texel = ACROSS / size;
  // One of these over one texel of floor, as a share of what lands there with nothing in the way.
  const worth = (step * step) / (texel * texel * Math.abs(d[2]));
  const land = (to: Float32Array, x: number, y: number, k: number): void => {
    const [u, v] = [
      (x / ACROSS + 0.5) * size - 0.5,
      (y / ACROSS + 0.5) * size - 0.5,
    ];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    if (i < 0 || j < 0 || i >= size - 1 || j >= size - 1) return;
    const [f, g] = [u - i, v - j];
    const at = j * size + i;
    to[at]! += k * (1 - f) * (1 - g);
    to[at + 1]! += k * f * (1 - g);
    to[at + size]! += k * (1 - f) * g;
    to[at + size + 1]! += k * f * g;
  };
  let seed = 7;
  const lot = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let j = 0; j < n; j += 1)
    for (let i = 0; i < n; i += 1) {
      const [a, b] = [(i + lot()) * step - 1.4, (j + lot()) * step - 1.4];
      const o = add(add(add([0, 0, HIGH / 2], side, a), up, b), d, -8);
      const meets = comesIn(o, d);
      if (meets === null) continue;
      const [p, face] = meets;
      const straight = add(o, d, -o[2] / d[2]);
      land(kept, straight[0], straight[1], worth);
      const f = 1 - (0.04 + 0.96 * (1 - Math.abs(dot(face, d))) ** 5);
      for (const [k, ior] of BENDS.entries()) {
        let way = refract(d, face, 1 / ior);
        let at = p;
        for (let bounce = 0; way !== null && bounce < 4; bounce += 1) {
          const [far, inward] = goesOut(at, way);
          at = add(at, way, far);
          if (inward === null) {
            land(came[k]!, at[0], at[1], worth * f * 0.8);
            break;
          }
          const out = refract(way, inward, ior);
          if (out !== null) {
            if (out[2] < -0.02) {
              const on = add(at, out, -at[2] / out[2]);
              land(came[k]!, on[0], on[1], worth * f * 0.9);
            }
            break;
          }
          way = add(way, inward, -2 * dot(way, inward));
        }
      }
    }
  const out = new Uint8Array(size * size * 4);
  const soft = (from: Float32Array): Float32Array => {
    const to = new Float32Array(from.length);
    for (let y = 1; y < size - 1; y += 1)
      for (let x = 1; x < size - 1; x += 1) {
        let v = 0;
        for (let k = -1; k <= 1; k += 1)
          for (let l = -1; l <= 1; l += 1)
            v +=
              from[(y + k) * size + x + l]! *
              (2 - Math.abs(k)) *
              (2 - Math.abs(l));
        to[y * size + x] = v / 16;
      }
    return to;
  };
  const shade = soft(soft(soft(kept)));
  const light = came.map(soft);
  for (let i = 0; i < size * size; i += 1) {
    for (let k = 0; k < 3; k += 1)
      out[i * 4 + k] = Math.min(
        255,
        Math.max(0, 1 - Math.min(1, shade[i]!) * 0.9 + light[k]![i]!) * 63.75,
      );
    out[i * 4 + 3] = 255;
  }
  return out;
}
