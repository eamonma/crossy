// The light on a baked picture where there is no graphics chip: apps/web/src/crews/floor/back/shader.ts, step for step,
// so that a server draws what a screen shows. The lights stand still and what is held is turned under them
// (design/crews/LONG-PLAYER.md, "The light"). light.test.ts lays it beside the web's own pictures. Pure.
import type { Baked } from "./bed";
import { NUMBERS } from "./numbers";

const { light: LIGHT, baked: B } = NUMBERS;
type V3 = readonly [number, number, number];

/** How it is held: turned about the upright, and tipped about the reader's level line, in radians. */
export interface Held {
  readonly turn: number;
  readonly tip: number;
}
export interface Lighting {
  readonly held: Held;
  readonly dark: boolean;
  /** Points to a length. */
  readonly k: number;
  /** The record's middle, in points: its sheen goes round that. */
  readonly record: readonly [number, number];
}

const unit = (v: readonly number[]): V3 => {
  const [x, y, z] = v as V3;
  const l = Math.sqrt(x * x + y * y + z * z);
  return [x / l, y / l, z / l];
};
/** The floor's up, as a reader who leans this far toward it has it. */
const LEANS = 0.3;
const UP: V3 = [0, Math.sin(LEANS), Math.cos(LEANS)];
/** A way as the reader has it, as the thing held has it. */
export function asHeld(way: readonly number[], { turn, tip }: Held): V3 {
  const [x, y, z] = unit(way);
  const [ct, st] = [Math.cos(turn), Math.sin(turn)];
  const [a, c] = [x * ct - z * st, x * st + z * ct];
  const [cp, sp] = [Math.cos(tip), Math.sin(tip)];
  return [a, y * cp - c * sp, y * sp + c * cp];
}
const step = (a: number, b: number, v: number): number => {
  let t = (v - a) / (b - a);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
};
const SQUARED = Float64Array.from({ length: 256 }, (_, i) => (i / 255) ** 2);
const fract = (v: number): number => v - Math.floor(v);
/** The shader measures in thousands of lengths. */
const UNIT = 1000;
/** How far the eye's way leans from one side to the other. */
const LEAN = 0.42;
/** The steps toward the sun, how far they go, and how far the first is. */
const [STEPS, FAR, FIRST] = [16, 0.05, 0.0006];

/** The picture as it is seen: red, green and blue, a byte to each. */
export function light(
  baked: Omit<Baked, "pin"> & { readonly pin?: Baked["pin"] },
  { held, dark, k, record }: Lighting,
): Uint8Array {
  const { wide: w, tall: h, shape, coat, pin = null } = baked;
  const [S, K, BAR, U, V] = [
    LIGHT.sun,
    LIGHT.key,
    LIGHT.bar,
    UP,
    [0, 0, 1],
  ].map((way) => asHeld(way, held)) as [V3, V3, V3, V3, V3];
  const { sun, sky, earth } = dark ? LIGHT.night : LIGHT.day;
  const [s0, s1, s2] = sun as unknown as V3;
  const [k0, k1, k2] = sky as unknown as V3;
  const [e0, e1, e2] = earth as unknown as V3;
  /** Half way between the key and the eye. */
  const key = unit([K[0] + V[0], K[1] + V[1], K[2] + V[2]]);
  const longer = Math.max(w, h);
  const lean = LEAN / longer;
  const share = 1 / (k * UNIT);
  const brass = pin && {
    x: w / 2 + pin[0] * longer,
    y: h / 2 + pin[1] * longer,
    r: pin[2] * longer,
  };
  const hills = shadows(baked, S, k);

  const rgb = new Uint8Array(w * h * 3);
  for (let j = 0; j < h; j += 1)
    for (let i = 0; i < w; i += 1) {
      const at = (j * w + i) * 4;
      const nx = (shape[at]! - 128) / B.facing;
      const ny = (shape[at + 1]! - 128) / B.facing;
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      const open = Math.min(shape[at + 3]! / B.open.times, 1.15);
      const a0 = SQUARED[coat[at]!]!;
      const a1 = SQUARED[coat[at + 1]!]!;
      const a2 = SQUARED[coat[at + 2]!]!;
      const sheen = coat[at + 3]! / 255;
      const lit = hills(i, j);

      let vx = V[0] - (i + 0.5 - w / 2) * lean;
      let vy = V[1] + (j + 0.5 - h / 2) * lean;
      let vz = V[2];
      let l = 1 / Math.sqrt(vx * vx + vy * vy + vz * vz);
      vx *= l;
      vy *= l;
      vz *= l;
      let hx = S[0] + vx;
      let hy = S[1] + vy;
      let hz = S[2] + vz;
      l = 1 / Math.sqrt(hx * hx + hy * hy + hz * hz);
      hx *= l;
      hy *= l;
      hz *= l;
      const nv = nx * vx + ny * vy + nz * vz;
      const nl = nx * S[0] + ny * S[1] + nz * S[2];
      const hemi = 0.5 + 0.5 * (nx * U[0] + ny * U[1] + nz * U[2]);
      const direct = Math.max(0, (nl + 0.06) / 1.06) * lit;
      let r = a0 * ((e0 + (k0 - e0) * hemi) * open + s0 * direct);
      let g = a1 * ((e1 + (k1 - e1) * hemi) * open + s1 * direct);
      let b = a2 * ((e2 + (k2 - e2) * hemi) * open + s2 * direct);

      // What it mirrors: the sky over the floor, and a long lamp.
      const rx = 2 * nv * nx - vx;
      const ry = 2 * nv * ny - vy;
      const rz = 2 * nv * nz - vz;
      const ru = rx * U[0] + ry * U[1] + rz * U[2];
      const rb = rx * BAR[0] + ry * BAR[1] + rz * BAR[2];
      let metal = 0;
      if (brass !== null) {
        const bx = i + 0.5 - brass.x;
        const by = j + 0.5 - brass.y;
        const d = Math.sqrt(bx * bx + by * by);
        if (d < brass.r + 1) metal = 1 - step(brass.r - 1, brass.r + 1, d);
      }
      const gloss = Math.min(1, sheen * 2) * (1 - metal);
      if (gloss > 0) {
        const nh = Math.max(nx * hx + ny * hy + nz * hz, 0);
        const m = step(0.1, 0.9, 0.5 + 0.5 * ru);
        const lamp = 1.25 * m + 1.6 * step(0.55, 0.95, rb);
        const edge = 1 - Math.min(1, Math.max(0, nv));
        const f = (0.035 + 0.55 * edge ** 5) * open;
        // Under this a glint is less than a colour's last step.
        const spec = nh > 0.8 ? lit * (nh ** 220 * 0.32 + nh ** 40 * 0.035) : 0;
        const floor = 0.7 * (1 - m);
        r += gloss * ((e0 * floor + k0 * lamp) * f + s0 * spec);
        g += gloss * ((e1 * floor + k1 * lamp) * f + s1 * spec);
        b += gloss * ((e2 * floor + k2 * lamp) * f + s2 * spec);
      }
      const turned = Math.max(0, sheen * 2 - 1);
      if (turned > 0.01) {
        // Turned on a wheel, the light goes round it in two fans.
        const px = (i + 0.5 - record[0]) * share;
        const py = -(j + 0.5 - record[1]) * share;
        const d = Math.max(Math.sqrt(px * px + py * py), 1e-4);
        const tx = -py / d;
        const ty = px / d;
        const c1 = tx * key[0] + ty * key[1];
        const c2 = tx * hx + ty * hy;
        const fan = c1 * c1 < 0.03 ? (1 - c1 * c1) ** 420 : 0;
        const wide = Math.max(1 - c2 * c2, 0) ** 26;
        const mix = Math.max(metal, Math.max(a0, a1, a2) >= 0.03 ? 1 : 0);
        const much = turned * step(0.02, 0.09, d);
        const p = lit * (fan * 0.17 + wide * 0.06);
        const q = fan * 0.1;
        r += much * (s0 * p + k0 * q) * (1 + (a0 * 2.2 - 1) * mix);
        g += much * (s1 * p + k1 * q) * (1 + (a1 * 2.2 - 1) * mix);
        b += much * (s2 * p + k2 * q) * (1 + (a2 * 2.2 - 1) * mix);
      }
      if (metal > 0.01) {
        // Matt brass takes the room in its own colour, and has no glint.
        const up = 0.5 + 0.5 * ru;
        const bar = step(0.1, 0.97, rb);
        const from = 0.12 + 0.83 * up * up;
        const lamp =
          (0.3 + 0.7 * lit) * (bar * bar * 0.62 + Math.max(nl, 0) ** 2 * 0.42);
        const much = (dark ? 1.5 : 1) * open * open;
        r += (r * 0.3 + a0 * (k0 * from + s0 * lamp) * much - r) * metal;
        g += (g * 0.3 + a1 * (k1 * from + s1 * lamp) * much - g) * metal;
        b += (b * 0.3 + a2 * (k2 * from + s2 * lamp) * much - b) * metal;
      }
      const most = Math.max(r, g, b);
      const over = most > 0.92 ? 1 / (1 + (most - 0.92) * 0.75) : 1;
      const to = (j * w + i) * 3;
      rgb[to] = Math.min(255, Math.sqrt(r * over) * 255 + 0.5);
      rgb[to + 1] = Math.min(255, Math.sqrt(g * over) * 255 + 0.5);
      rgb[to + 2] = Math.min(255, Math.sqrt(b * over) * 255 + 0.5);
    }
  return rgb;
}

/** A block of the picture this many points a side is looked at as one. */
const BLOCK = 16;
/** How much of the sun gets to a point past the picture's own hills. */
function shadows(
  { wide: w, tall: h, shape }: Pick<Baked, "wide" | "tall" | "shape">,
  S: V3,
  k: number,
): (i: number, j: number) => number {
  const slope = (UNIT * k) / Math.max(S[2], 0.12);
  const [wx, wy] = [S[0] * slope, -S[1] * slope];
  const high = (at: number): number => shape[at * 4 + 2]!;
  const tallest = tallestToward(high, w, h, wx * FAR, wy * FAR);
  const across = Math.ceil(w / BLOCK);
  const thousandth = 0.001 / B.high.times;
  return (i, j) => {
    const here = high(j * w + i);
    // Nothing on its way to the sun is higher than it is.
    const most = tallest[((j / BLOCK) | 0) * across + ((i / BLOCK) | 0)]!;
    if (here >= most) return 1;
    // And past this even the tallest is too far off to be in the way.
    const past = ((most - here) * thousandth + 0.0004) / 0.9;
    const grain = fract(
      52.9829189 * fract((i + 0.5) * 0.06711056 + (j + 0.5) * 0.00583715),
    );
    let s = 1;
    for (let n = 0; n < STEPS; n += 1) {
      let t = (n + 0.35 + grain) / STEPS;
      t = t * t * FAR + FIRST;
      if (t > past) break;
      const x = Math.min(Math.max(i + wx * t, 0), w - 1.001);
      const y = Math.min(Math.max(j + wy * t, 0), h - 1.001);
      const a = x | 0;
      const b = y | 0;
      const u = x - a;
      const v = y - b;
      const at = b * w + a;
      const up =
        (high(at) * (1 - u) + high(at + 1) * u) * (1 - v) +
        (high(at + w) * (1 - u) + high(at + w + 1) * u) * v;
      const over = (up - here) * thousandth - t;
      const c = 1 - step(-0.0004 - t * 0.1, 0.0009 + t * 0.05, over);
      if (c < s) s = c;
      if (s === 0) break;
    }
    return s;
  };
}
/** For each block, the tallest point there is from it to as far as its shadows come from. */
function tallestToward(
  high: (at: number) => number,
  w: number,
  h: number,
  dx: number,
  dy: number,
): Uint8Array {
  const [across, down] = [Math.ceil(w / BLOCK), Math.ceil(h / BLOCK)];
  const own = new Uint8Array(across * down);
  for (let j = 0; j < h; j += 1)
    for (let i = 0; i < w; i += 1) {
      const b = ((j / BLOCK) | 0) * across + ((i / BLOCK) | 0);
      const v = high(j * w + i);
      if (v > own[b]!) own[b] = v;
    }
  /** A block more, for the points between. */
  const reach = (d: number): readonly [number, number] => {
    const far = Math.ceil((Math.abs(d) + 2) / BLOCK) + 1;
    return d < 0 ? [-far, 1] : [-1, far];
  };
  const [[l, r], [u, d]] = [reach(dx), reach(dy)];
  const out = new Uint8Array(across * down);
  for (let j = 0; j < down; j += 1)
    for (let i = 0; i < across; i += 1) {
      let most = 0;
      for (let q = Math.max(0, j + u); q <= Math.min(down - 1, j + d); q += 1)
        for (
          let p = Math.max(0, i + l);
          p <= Math.min(across - 1, i + r);
          p += 1
        )
          most = Math.max(most, own[q * across + p]!);
      out[j * across + i] = most;
    }
  return out;
}
