// How a puzzle goes from the hand back to its place: one movement, by one clock. It starts from where it is and as
// fast as it was going, sets off at once, and comes to a stand where it lay. Down, round to flat, level, whole again
// and as large as it was, each slows to nothing, and nothing happens at the end. The rules are
// design/crews/PUZZLE-IN-HAND.md's. Pure.
import { clamp } from "./math";
import { spring, swept } from "./motion";

/** A puzzle as the hand has it: how far up, how it is turned, and how fast each of those goes. */
export interface FromHand {
  readonly up: number;
  readonly upV: number;
  /** Round the upright, 0 with its front to the reader, and tipped about the reader's level line. */
  readonly turn: number;
  readonly turnV: number;
  readonly tip: number;
  readonly tipV: number;
  /** How much of it is in, how far its colours have run together, and how far it has given under a press. */
  readonly at: number;
  readonly settle: number;
  readonly effort: number;
}

/** Seconds the way down takes, and so many more for a whole half turn. */
const DOWN = 0.44;
const TURNING = 0.12;
/** How hard it sets off: a thing let go does not wait. */
const EAGER = 4;
/** The share of that by which it is flat, and by which its squares are on and it has let go of a press. */
const FLAT = 0.85;
const WHOLE = 0.6;
/** How far up it is when it touches, and how hard it does. */
export const TOUCHES = 0.012;
export const SOFTLY = 0.1;
/** With less motion it sinks, this quickly. */
const SINKS_HZ = 2.5;

/**
 * Where something is after a share `s` of so many seconds that was at `x`, going at `v`, and is on its way to
 * nothing. It begins at the speed it had, and at the end it has neither speed nor push.
 */
function along(x: number, v: number, s: number, seconds: number): number {
  if (s >= 1) return 0;
  const [s2, s3] = [s * s, s * s * s];
  return (
    x * (1 - s3 * (10 - 15 * s + 6 * s2)) +
    v * seconds * (s - s3 * (6 - 8 * s + 3 * s2)) -
    x * EAGER * s2 * (1 - s) ** 3
  );
}

export class Home {
  up: number;
  turn: number;
  tip: number;
  at: number;
  settle: number;
  effort: number;
  upV: number;
  turnV: number;
  tipV: number;
  /** It lies where it lay. */
  down = false;
  private readonly from: FromHand;
  private readonly seconds: number;
  private time = 0;
  /** It has touched the floor. */
  touched = false;

  constructor(from: FromHand) {
    // From a hand that throws it up it would go out of the reader's sight first.
    const upV = clamp(from.upV, -8, 4);
    this.from = { ...from, upV };
    this.up = from.up;
    this.turn = from.turn;
    this.tip = from.tip;
    this.at = from.at;
    this.settle = from.settle;
    this.effort = from.effort;
    this.upV = upV;
    this.turnV = from.turnV;
    this.tipV = from.tipV;
    // Not far up yet, it has less of a way to go.
    const share = Math.max(0.55, Math.sqrt(clamp(from.up, 0, 1)));
    this.seconds =
      DOWN * share + TURNING * Math.min(1, Math.abs(from.turn) / Math.PI);
  }

  /** True once, as it touches. */
  step(dt: number, still: boolean): boolean {
    this.time += dt;
    const { from, seconds } = this;
    const s = Math.min(1, this.time / seconds);
    if (still) {
      const sinks = (x: number, v: number) => spring(x, v, 0, SINKS_HZ, 1, dt);
      [this.up, this.upV] = sinks(this.up, this.upV);
      [this.turn, this.turnV] = sinks(this.turn, this.turnV);
      [this.tip, this.tipV] = sinks(this.tip, this.tipV);
    } else {
      const was = { up: this.up, turn: this.turn, tip: this.tip };
      const [flat, by] = [seconds * FLAT, this.time / (seconds * FLAT)];
      this.up = Math.max(0, along(from.up, from.upV, s, seconds));
      this.turn = along(from.turn, from.turnV, by, flat);
      this.tip = along(from.tip, from.tipV, by, flat);
      this.upV = (this.up - was.up) / dt;
      this.turnV = (this.turn - was.turn) / dt;
      this.tipV = (this.tip - was.tip) / dt;
    }
    const whole = swept(Math.min(1, s / WHOLE));
    this.effort = from.effort * (1 - whole);
    this.at = from.at + (1 - from.at) * whole;
    this.settle =
      from.settle + (1 - from.settle) * swept(clamp((s - 0.3) / WHOLE, 0, 1));
    if (still ? this.up <= 0.001 : s >= 1) {
      this.up = this.turn = this.tip = this.effort = 0;
      this.upV = this.turnV = this.tipV = 0;
      this.at = this.settle = 1;
      this.down = true;
    }
    if (this.touched || this.up >= TOUCHES) return false;
    this.touched = true;
    return true;
  }
}
