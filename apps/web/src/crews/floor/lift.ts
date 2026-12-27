// Up off the floor and into the hand: where the crystal is on the way, and how large. Pure.
import { HIGH } from "./glass";
import { add, after, between, clamp, mix, spin, turn } from "./math";
import type { Eye, Pose } from "./math";

/** The hand's place on the screen, and the crystal's radius in it, in pixels. */
export interface Hand {
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

/** From where it lies, `up` of the way to the hand, and turned as far as it has been there. */
export function lifted(
  eye: Eye,
  low: Pose,
  hand: Hand,
  up: number,
  tilt: { readonly a: number; readonly b: number },
): Pose {
  if (up <= 0.001) return low;
  const from = eye.see(low.at);
  const u = Math.min(1.06, up);
  const r = mix(low.k * from.s, hand.r, u);
  const ray = eye.ray(mix(from.x, hand.x, u), mix(from.y, hand.y, u));
  // Near enough to the eye that nothing on the floor stands before it.
  const depth = (eye.f / from.s) ** (1 - u) * (eye.f / 260) ** u;
  const along = -(ray[0] * eye.z[0] + ray[1] * eye.z[1] + ray[2] * eye.z[2]);
  const middle = add(eye.at, ray, depth / along);
  const full = after(
    eye.q,
    after(turn([0, 1, 0], tilt.a), turn([1, 0, 0], tilt.b)),
  );
  const q = between(low.q, full, clamp(u, 0, 1));
  const k = (r * depth) / eye.f;
  // In the hand it is turned about its middle, and not about its foot.
  const foot = spin(q, [0, 0, HIGH * 0.42 * k * clamp(u, 0, 1)]);
  return { at: add(middle, foot, -1), q, k };
}
