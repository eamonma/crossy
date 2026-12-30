// How a slab lies: where it is, as it was set by hand, as it rocks, and on its way to being gone or there. Pure.
import { after, smooth, turn } from "./math";
import type { Pose } from "./math";
import type { Slab } from "./things";

/**
 * How far a puzzle sinks as it goes, in places. It goes down and never up: the table is up over it then with its
 * chairs, and one that rose would be seen through them.
 */
const SINKS = 0.3;
/** And how much smaller it is by then, since from above a thing that only sinks hardly seems to move. */
const SHRINKS = 0.1;

/** How much lower one is for going, when so much of it is there. */
export const sunk = (here: number): number => -SINKS * (1 - smooth(0, 1, here));

/**
 * `up` and `flip` are what else is done to it: how high it is thrown, and how far it has turned over; and `loose` is how
 * much of the way it was set by hand is still seen.
 */
export function poseOf(slab: Slab, up = 0, flip = 0, loose = 1): Pose {
  return {
    at: [slab.x, -slab.y, slab.z + up + sunk(slab.here)],
    q: after(
      turn([0, 0, 1], -slab.yaw),
      after(
        turn([1, 0, 0], -(slab.tiltX + slab.levelX) * loose),
        turn([0, 1, 0], (slab.tiltY + slab.levelY) * loose + flip),
      ),
    ),
    k: 1 - SHRINKS * (1 - smooth(0, 1, slab.here)),
  };
}
