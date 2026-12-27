// The little of three dimensions the floor's drawing needs. Its x goes right, y up the screen and z toward the
// reader, so the floor's own y, which goes down the screen, is turned round on the way in. Pure.
export type V3 = readonly [number, number, number];
export type Quat = readonly [number, number, number, number];
export type M4 = Float32Array;

export const TAU = Math.PI * 2;
export const clamp = (v: number, a: number, b: number): number =>
  Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export const add = (a: V3, b: V3, k = 1): V3 => [
  a[0] + b[0] * k,
  a[1] + b[1] * k,
  a[2] + b[2] * k,
];
export const sub = (a: V3, b: V3): V3 => [
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
];
export const times = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3): number =>
  a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const long = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V3): V3 => times(a, 1 / Math.max(1e-9, long(a)));

/** Not turned at all. */
export const LEVEL: Quat = [0, 0, 0, 1];
export function turn(axis: V3, angle: number): Quat {
  const s = Math.sin(angle / 2);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)];
}
/** `b` first and then `a`. */
export const after = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export function spin(q: Quat, v: V3): V3 {
  const u: V3 = [q[0], q[1], q[2]];
  const t = times(cross(u, v), 2);
  return add(add(v, t, q[3]), cross(u, t));
}
export function between(a: Quat, b: Quat, t: number): Quat {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const s = d < 0 ? -1 : 1;
  d *= s;
  let [k, l] = [1 - t, t * s];
  if (d < 0.9995) {
    const w = Math.acos(d);
    k = Math.sin((1 - t) * w) / Math.sin(w);
    l = (Math.sin(t * w) / Math.sin(w)) * s;
  }
  const q = [0, 1, 2, 3].map((i) => a[i]! * k + b[i]! * l);
  const n = Math.hypot(...q);
  return [q[0]! / n, q[1]! / n, q[2]! / n, q[3]! / n];
}
/** The turn that takes x, y and z to these three. */
export function facing(x: V3, y: V3, z: V3): Quat {
  const t = x[0] + y[1] + z[2];
  if (t > 0) {
    const s = Math.sqrt(t + 1) * 2;
    return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4];
  }
  if (x[0] > y[1] && x[0] > z[2]) {
    const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2;
    return [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s];
  }
  if (y[1] > z[2]) {
    const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2;
    return [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s];
  }
  const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2;
  return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s];
}

/** Something's place: where, which way round, and how large. */
export interface Pose {
  readonly at: V3;
  readonly q: Quat;
  readonly k: number;
}
export function matrix({ at, q, k }: Pose): M4 {
  const [x, y, z] = [
    spin(q, [k, 0, 0]),
    spin(q, [0, k, 0]),
    spin(q, [0, 0, k]),
  ];
  return new Float32Array([...x, 0, ...y, 0, ...z, 0, ...at, 1]);
}
function multiply(a: M4, b: M4): M4 {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c += 1)
    for (let r = 0; r < 4; r += 1)
      for (let i = 0; i < 4; i += 1)
        o[c * 4 + r]! += a[i * 4 + r]! * b[c * 4 + i]!;
  return o;
}

/** Where the reader is, and what is seen from there. */
export class Eye {
  at: V3 = [0, 0, 10];
  /** To the right, up, and toward the reader. */
  x: V3 = [1, 0, 0];
  y: V3 = [0, 1, 0];
  z: V3 = [0, 0, 1];
  /** How far a thing one across is when it is one pixel large. */
  f = 1000;
  w = 1;
  h = 1;
  look(at: V3, z: V3, up: V3): void {
    this.at = at;
    this.z = unit(z);
    this.x = unit(cross(up, this.z));
    this.y = cross(this.z, this.x);
  }
  get q(): Quat {
    return facing(this.x, this.y, this.z);
  }
  /** World to clip. */
  get view(): M4 {
    const { x, y, z, at, f, w, h } = this;
    const [near, far] = [0.4, 400];
    const v = new Float32Array([
      ...[x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0],
      ...[-dot(x, at), -dot(y, at), -dot(z, at), 1],
    ]);
    const p = new Float32Array([
      ...[(2 * f) / w, 0, 0, 0, 0, (2 * f) / h, 0, 0],
      ...[0, 0, (far + near) / (near - far), -1],
      ...[0, 0, (2 * far * near) / (near - far), 0],
    ]);
    return multiply(p, v);
  }
  /** On the screen, and how many pixels one across is there. */
  see(p: V3): { x: number; y: number; s: number } {
    const d = sub(p, this.at);
    const depth = Math.max(0.01, -dot(d, this.z));
    const s = this.f / depth;
    return {
      x: this.w / 2 + dot(d, this.x) * s,
      y: this.h / 2 - dot(d, this.y) * s,
      s,
    };
  }
  /** The way from the eye through a point of the screen. */
  ray(px: number, py: number): V3 {
    return unit(
      add(
        add(
          times(this.x, (px - this.w / 2) / this.f),
          this.y,
          -(py - this.h / 2) / this.f,
        ),
        this.z,
        -1,
      ),
    );
  }
}
