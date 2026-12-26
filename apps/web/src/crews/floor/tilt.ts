// A puzzle held up in the crystal, turned by a finger: to the left its squares come off again, last first,
// and to the right it goes over and shows its back. Pure.
import { clamp } from "./math";
import { spring } from "./motion";

/** How far it is turned for all of a puzzle to go, and past where it goes over. */
const TAKES = 1.05;
const OVER = 0.8;
/** Turned less than this it is only held crooked. */
const SLACK = 0.04;

export class Tilt {
  /** Round the upright, and round the level line. */
  a = 0;
  b = 0;
  /** A finger has it. */
  held = false;
  private va = 0;
  private vb = 0;
  private to = 0;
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
  }
  /** On its way back to its place, face up. */
  right(): void {
    this.to = 0;
    this.held = false;
  }
  take(): void {
    this.held = true;
    this.from = { a: this.a, b: this.b };
  }
  /** The finger has gone this far, in pixels, on glass of this radius. Its skin goes with the finger. */
  drag(x: number, y: number, r: number): void {
    this.a = clamp(this.from.a + x / (r * 0.92), -TAKES - 0.12, Math.PI + 0.3);
    this.b = clamp(this.from.b + y / (r * 1.5), -0.5, 0.5);
    this.va = this.vb = 0;
  }
  /** Let go at so many pixels a second. */
  letGo(speed: number, r: number): void {
    this.held = false;
    const on = this.a + (speed / r) * 0.16;
    this.to = this.a > 0 && on > OVER + (this.over ? 1.2 : 0) ? Math.PI : 0;
  }
  turnOver(): void {
    this.held = false;
    this.to = this.over ? 0 : Math.PI;
  }

  /** `at` is how much of the puzzle is in: played back, the glass comes round as the squares do. */
  step(dt: number, at: number, still: boolean): boolean {
    if (this.held) return false;
    const { to } = this;
    if (this.a < 0 && at < 1 && to === 0) {
      this.a = Math.min(this.a + dt * 3, -(1 - at) * (TAKES - SLACK) - SLACK);
      this.va = 0;
    } else
      [this.a, this.va] = spring(
        this.a,
        this.va,
        to,
        1.5,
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
    if (!moves) Object.assign(this, { a: to, b: 0, va: 0, vb: 0 });
    return moves;
  }
}
