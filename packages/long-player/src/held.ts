// How large a puzzle's back is in the hand (vectors/long-player/held.json). The front is seen through the crystal,
// which makes it larger, and the back lies on the crystal's foot with no glass before it. So the back is a larger
// thing than what is on the foot, and comes to its size as it turns. Pure.
import { NUMBERS } from "./numbers";

const { half: HALF, shows, lens, middle, grown: GROWN } = NUMBERS.held;

type Sides = readonly [number, number];

/** How large one side of the front is seen, before the distance of the eye. `side` is of the longer. */
function seen(side: number): number {
  const s = Math.min(HALF, (HALF * side) / shows);
  return s * (lens.near - lens.far * s * s);
}
/** The back's own sides, the longer 1000: the shape its front is seen in through the glass. */
export function sidesOf(rows: number, cols: number): Sides {
  const longer = Math.max(rows, cols);
  const side = (squares: number): number =>
    (1000 * seen(squares / longer)) / seen(1);
  return [side(cols), side(rows)];
}

/**
 * Half the back's sides as it lies on the crystal's foot, in the crystal's radii. At rest it is as large on the screen
 * as the front is there. `sides` are its own, `eye` the camera's focal length over the crystal's radius on the screen,
 * and `turn` how far it is turned about the upright: 0 is the front at rest and a half turn the back.
 */
export function heldHalf(sides: Sides, eye: number, turn: number): Sides {
  const t = Math.min(1, Math.max(0, -Math.cos(turn) / GROWN));
  const grown = t * t * (3 - 2 * t);
  const rest = (seen(1) * (eye - middle)) / (eye + lens.deep);
  const half = HALF + (rest - HALF) * grown;
  const longer = Math.max(...sides);
  return [(sides[0] / longer) * half, (sides[1] / longer) * half];
}
