// Where the crew's chairs stand round the table, and how high the table and the chairs are over the floor under
// them, so that nothing that goes or comes there is ever seen through one. Pure.
import type { FloorChair } from "./look";
import { add, turn } from "./math";
import type { Pose } from "./math";

/** A chair's size in the table's radii, and among many. */
const WIDE = 0.84;
const AMONG_MANY = 0.74;
const MANY = 7;
/** How far out it stands, in the table's radii: pulled up, or back from it. */
const UP = 1.12;
const BACK = 1.4;
/** From its middle to its outside, and how high its seat is in the middle, in its own size (mesh.ts). */
export const CHAIR_REACH = 0.5;
export const CHAIR_SEAT = 0.25;
/** The underside of the table's rim, in its radii. */
export const TABLE_UNDER = 0.44;

export function chairPose(chair: FloorChair, count: number, table: Pose): Pose {
  const far = chair.up ? UP : BACK;
  // `turn` goes the way the floor's y does, down the screen.
  const [c, s] = [Math.cos(chair.turn), -Math.sin(chair.turn)];
  return {
    at: add(table.at, [c * far * table.k, s * far * table.k, 0]),
    q: turn([0, 0, 1], Math.atan2(-c, s) + Math.PI),
    k: WIDE * (count > MANY ? AMONG_MANY : 1) * table.k,
  };
}

/** From a point of the floor to the nearest edge of the table or a chair; less than nothing under one. */
export function clearOf(
  x: number,
  y: number,
  table: Pose,
  chairs: readonly FloorChair[],
): number {
  let least = Math.hypot(x - table.at[0], y - table.at[1]) - table.k;
  for (const chair of chairs) {
    const { at, k } = chairPose(chair, chairs.length, table);
    least = Math.min(least, Math.hypot(x - at[0], y - at[1]) - CHAIR_REACH * k);
  }
  return least;
}

/** How high the lowest thing is that stands over a point of the floor; null for the open sky. */
export function coverOver(
  x: number,
  y: number,
  table: Pose,
  chairs: readonly FloorChair[],
): number | null {
  let least = Infinity;
  if (Math.hypot(x - table.at[0], y - table.at[1]) < table.k)
    least = table.at[2] + TABLE_UNDER * table.k;
  for (const chair of chairs) {
    const { at, k } = chairPose(chair, chairs.length, table);
    if (Math.hypot(x - at[0], y - at[1]) < CHAIR_REACH * k)
      least = Math.min(least, at[2] + CHAIR_SEAT * k);
  }
  return least === Infinity ? null : least;
}
