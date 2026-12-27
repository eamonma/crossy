// The crew's table as something to use: it stands small among the puzzles with the crystal on it, comes up
// large when it is touched so that its edge can be turned, and has a bell that stands while there is sound
// and lies on its side while there is none. What turning does is table.ts. Pure.
import { CHAIRS_REACH, TABLE_ROOM } from "./measures";
import { TAU, add, after, clamp, mix, spin, turn } from "./math";
import type { Pose } from "./math";
import { spring } from "./motion";

/** Its top from the floor, and the crystal's foot, in the table's radii. */
export const TABLE_TOP = 0.565;
export const SEAT = 0.6;
/** Its radius among dailies, in places, and the least it is drawn while there is room, in pixels. */
const RADIUS = 0.42;
const LEAST_PX = 23;
/** The bell's height, and how far out it stands. */
const BELL = 0.42;
const BELL_AT = 0.83;
/** How far up it comes for a mouse that is only over it. */
const NOTICED = 0.22;

export class Tabletop {
  /** 0 among the puzzles, 1 up. */
  up = 0;
  /** Somebody has pressed it, so it stays up. */
  stays = false;
  /** A mouse is over it. */
  noticed = false;
  private upV = 0;
  private wants = false;
  /** 1 while the bell stands. */
  private stands: number;
  private standsV = 0;
  private swing = 0;
  private swingV = 0;

  constructor(public sounds: boolean) {
    this.stands = sounds ? 1 : 0;
  }

  raise(up: boolean, stays = false): void {
    this.wants = up;
    this.stays = up && stays;
  }
  /** The bell is pressed: it gets up and rings, or lies down. */
  ring(on: boolean): void {
    this.sounds = on;
    if (on) this.swingV = 12;
  }

  /**
   * Its radius in places, at `s` pixels a place in a canvas `short` pixels across the shorter way. Down, its
   * chairs never reach the first puzzle, however far off all of it is.
   */
  radius(s: number, short: number, grain = 1): number {
    const room = TABLE_ROOM / CHAIRS_REACH;
    const own = RADIUS * mix(0.62, 1, clamp((grain - 1 / 3) * 1.5, 0, 1));
    const down = clamp(LEAST_PX / s, own, room);
    const up = Math.max(down * 1.05, clamp(short * 0.215, 84, 124) / s);
    return mix(down, up, this.up);
  }

  /** `turning` while it is turned back or a hand is on it. False once nothing moves. */
  step(dt: number, turning: boolean, still: boolean): boolean {
    const up = this.wants || turning ? 1 : this.noticed ? NOTICED : 0;
    [this.up, this.upV] = spring(
      this.up,
      this.upV,
      up,
      2.6,
      still ? 1 : 0.7,
      dt,
    );
    const moves = Math.abs(this.upV) > 0.004 || Math.abs(this.up - up) > 0.002;
    if (!moves) [this.up, this.upV] = [up, 0];
    const to = this.sounds ? 1 : 0;
    [this.stands, this.standsV] = spring(
      this.stands,
      this.standsV,
      to,
      to === 1 ? 3.2 : 2.2,
      still ? 1 : 0.6,
      dt,
    );
    if (this.stands < 0) {
      this.stands = 0;
      this.standsV *= still ? 0 : -0.3;
    }
    const falls =
      Math.abs(this.standsV) > 0.01 || Math.abs(this.stands - to) > 0.004;
    if (!falls) [this.stands, this.standsV] = [to, 0];
    this.swingV += (-((TAU * 2.9) ** 2) * this.swing - 4.4 * this.swingV) * dt;
    this.swing += this.swingV * dt;
    const rings = Math.abs(this.swing) + Math.abs(this.swingV) * 0.05 > 0.004;
    if (!rings || still) this.swing = this.swingV = 0;
    return moves || falls || (rings && !still);
  }

  /** Where the bell stands on a table that lies here and has turned this far. */
  bell({ at, k: r }: Pose, turned: number): Pose {
    const k = r * BELL;
    const a = 0.75 - turned;
    // It goes over its lip, and lies on that and its shoulder.
    const tip = (1 - clamp(this.stands, 0, 1.06)) * 1.83 + this.swing * 0.5;
    const facing = turn([0, 0, 1], a + TAU / 4);
    const q = after(facing, turn([0, 1, 0], tip));
    const lip = tip >= 0 ? 0.5 : -0.5;
    const foot = spin(turn([0, 0, 1], a), [r * BELL_AT, 0, TABLE_TOP * r]);
    const edge = add(add(at, foot), spin(facing, [lip * k, 0, 0]));
    return { at: add(edge, spin(q, [lip * k, 0, 0]), -1), q, k };
  }
}
