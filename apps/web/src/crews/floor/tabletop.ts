// The crew's table as something to use: it stands small among the puzzles with the crystal on it, and comes up
// large when it is touched so that its rim can be turned. What turning does is table.ts, and the hand on the
// rim is rim.ts. Pure.
import { CHAIRS_REACH, TABLE_ROOM } from "./measures";
import { clamp, mix } from "./math";
import { spring } from "./motion";

/** Its top from the floor, and the crystal's foot, in the table's radii. */
export const TABLE_TOP = 0.565;
export const SEAT = 0.53;
/** Its radius among dailies, in places, and the least it is drawn while there is room, in pixels. */
const RADIUS = 0.42;
const LEAST_PX = 23;
/** Up, its radius is this much of the shorter side, between these many pixels. */
const UP = 0.25;
const UP_PX = [80, 136] as const;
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

  raise(up: boolean, stays = false): void {
    this.wants = up;
    this.stays = up && stays;
  }

  /** It is down at once. */
  lies(): void {
    this.wants = this.stays = this.noticed = false;
    this.up = this.upV = 0;
  }

  /**
   * Its radius in places, at `s` pixels a place in a canvas `short` pixels across the shorter way, where there are
   * `side` pixels from its middle to the nearer edge. Down, its
   * chairs never reach the first puzzle, however far off all of it is.
   */
  radius(s: number, short: number, side: number, grain = 1): number {
    const down = this.down(s, grain);
    return mix(down, this.raised(s, short, side, grain), this.up);
  }
  /** The same once it is up. */
  raised(s: number, short: number, side: number, grain = 1): number {
    const [least, most] = UP_PX;
    return Math.max(
      this.down(s, grain) * 1.05,
      Math.min(clamp(short * UP, least, most), side / (CHAIRS_REACH + 0.06)) /
        s,
    );
  }
  /** And while it is down. */
  down(s: number, grain: number): number {
    const own = RADIUS * mix(0.62, 1, clamp((grain - 1 / 3) * 1.5, 0, 1));
    return clamp(LEAST_PX / s, own, TABLE_ROOM / CHAIRS_REACH);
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
    return moves;
  }
}
