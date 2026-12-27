// A puzzle held up in the crystal, turned by a finger: to the left its squares come off again, last first,
// and to the right it goes over and shows its back. Pure.
import { NUMBERS } from "@crossy/long-player";
import { clamp } from "./math";
import { spring, swept } from "./motion";

/** How far it is turned for all of a puzzle to go, and past where it goes over. */
const TAKES = 1.05;
const OVER = 0.8;
/** How far it goes past its back, and either way over: its back has a sheen to be played with. */
const { past: PAST, tips: TIPS } = NUMBERS.hand;
/** Turned less than this it is only held crooked. */
const SLACK = 0.04;
/** Taken up it swings this far past flat, sixteen degrees, and is there after so many seconds. */
const SWINGS = (16 / 180) * Math.PI;
const SWING_PEAKS = 0.24;
/** How quickly it comes back from that, and from a hand. */
const SWING_HOME_HZ = 1.8;
const HOME_HZ = 1.5;

export class Tilt {
  /** Round the upright, and round the level line. */
  a = 0;
  b = 0;
  /** A finger has it. */
  held = false;
  private va = 0;
  private vb = 0;
  private to = 0;
  /** Seconds into its swing on the way to the hand. */
  private arriving: number | null = null;
  /** It is on its way back from that. */
  private swings = false;
  private from = { a: 0, b: 0 };

  /** Its back is to the reader, or will be. */
  get over(): boolean {
    return this.to > 1;
  }
  get backs(): boolean {
    return Math.cos(this.a) < 0;
  }
  /** How much of the puzzle to show, 0 to 1; null while it is not being played. */
  get shows(): number | null {
    return this.a < -SLACK
      ? Math.max(0, 1 + (this.a + SLACK) / (TAKES - SLACK))
      : null;
  }

  level(): void {
    Object.assign(this, { a: 0, b: 0, va: 0, vb: 0, to: 0, held: false });
    this.arriving = null;
  }
  /**
   * It is taken up. On its way it swings past flat and settles, so that it is seen to have another side. It is
   * part of coming to the hand, and a finger takes it over at any moment.
   */
  arrives(): void {
    this.level();
    this.arriving = 0;
  }
  /** On its way back to its place, face up. */
  right(): void {
    this.arriving = null;
    this.to = 0;
    this.held = false;
  }
  take(): void {
    this.arriving = null;
    this.swings = false;
    this.held = true;
    this.from = { a: this.a, b: this.b };
  }
  /** The finger has gone this far, in pixels, on glass of this radius. Its skin goes with the finger. */
  drag(x: number, y: number, r: number): void {
    this.a = clamp(this.from.a + x / (r * 0.92), -TAKES - 0.12, Math.PI + PAST);
    this.b = clamp(this.from.b + y / (r * 1.5), -TIPS, TIPS);
    this.va = this.vb = 0;
  }
  /** Let go at so many pixels a second. */
  letGo(speed: number, r: number): void {
    this.held = false;
    const on = this.a + (speed / r) * 0.16;
    this.to = this.a > 0 && on > OVER + (this.over ? 1.2 : 0) ? Math.PI : 0;
  }
  turnOver(): void {
    this.arriving = null;
    this.swings = false;
    this.held = false;
    this.to = this.over ? 0 : Math.PI;
  }

  /** `at` is how much of the puzzle is in: played back, the glass comes round as the squares do. */
  step(dt: number, at: number, still: boolean): boolean {
    if (this.held) return false;
    if (this.arriving !== null && !still) {
      this.arriving += dt;
      const t = Math.min(1, this.arriving / SWING_PEAKS);
      const was = this.a;
      this.a = SWINGS * swept(t);
      this.va = t < 1 ? (this.a - was) / dt : 0;
      if (t === 1) {
        this.arriving = null;
        this.swings = true;
      }
      return true;
    }
    this.arriving = null;
    const { to } = this;
    if (this.a < 0 && at < 1 && to === 0) {
      this.a = Math.min(this.a + dt * 3, -(1 - at) * (TAKES - SLACK) - SLACK);
      this.va = 0;
    } else
      [this.a, this.va] = spring(
        this.a,
        this.va,
        to,
        this.swings ? SWING_HOME_HZ : HOME_HZ,
        still ? 1 : 0.62,
        dt,
      );
    [this.b, this.vb] = spring(this.b, this.vb, 0, 1.6, still ? 1 : 0.5, dt);
    const moves =
      Math.abs(this.va) +
        Math.abs(this.vb) +
        Math.abs(this.a - to) +
        Math.abs(this.b) >
      0.006;
    if (!moves)
      Object.assign(this, { a: to, b: 0, va: 0, vb: 0, swings: false });
    return moves;
  }
}
