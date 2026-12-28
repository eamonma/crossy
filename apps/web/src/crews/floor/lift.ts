// Up off the floor and into the hand: where the crystal is on the way, and how large. Pure.
import { NUMBERS } from "@crossy/long-player";
import { MIDDLE } from "./glass";
import { add, after, between, clamp, mix, smooth, spin, turn } from "./math";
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
  // Turned about its own upright and then tipped about the reader's level line, so that it tips the way the finger goes
  // whichever side is seen.
  const own = after(turn([1, 0, 0], tilt.b), turn([0, 1, 0], tilt.a));
  const q = after(between(low.q, eye.q, clamp(u, 0, 1)), own);
  const k = (r * depth) / eye.f;
  // In the hand it is turned about its middle, and not about its foot.
  const foot = spin(q, [0, 0, MIDDLE * k * clamp(u, 0, 1)]);
  return { at: add(middle, foot, -1), q, k };
}

/** Half the longer side of a front in the hand, in the crystal's radii. A little of its edge is out of the picture. */
export const IN_HAND = NUMBERS.held.half / NUMBERS.held.shows;
/** How much of the picture the crystal is given the front takes: all of it with its edge, and in the hand more. */
export const shareOf = (up: number): number =>
  mix(0.96, 1 / NUMBERS.held.shows, smooth(0, 1, up));
/**
 * Half the longer side of its front as that stands on the crystal's foot, in the crystal's radii: its own size as it
 * leaves the floor, and what a hand has it at up there. On the screen it goes evenly from the one to the other, as the
 * glass round it does. `low` is the crystal's radius on the floor, and the pixels a place there.
 */
export function frontHalf(
  size: { readonly w: number; readonly h: number },
  low: { readonly r: number; readonly s: number },
  hand: number,
  up: number,
): number {
  const u = clamp(up, 0, 1);
  const own = (Math.max(size.w, size.h) / 2) * low.s;
  return mix(own, IN_HAND * hand, u) / mix(low.r * low.s, hand, u);
}
