// The crew's table as a thing to turn. Turned to the left it takes the floor back, twelve puzzles a turn;
// it is heavy, runs on when let go fast, and then winds itself forward to today. Past today, and before
// the first puzzle, there is nothing, so it leans that far and no more. Pure.
import { clamp } from "./camera";

const TAU = Math.PI * 2;
/** Puzzles in one turn. */
export const PER_TURN = 12;
/** How far it leans where there is nothing more, in radians. */
const LEANS = 0.5;
/** Seconds it waits, once still, before it winds forward. */
const WAITS = 0.7;

export class Table {
  /** Radians from today: less than nothing is back. */
  turn = 0;
  speed = 0;
  /** Whose hand is on it. */
  hand: string | null = null;
  /** Where the hand has taken it, the leaning not counted. */
  private taken = 0;
  private from = 0;
  private rest = 0;
  private wants: number | null = null;

  /** How many puzzles there are. */
  constructor(private count: () => number) {}

  private get least(): number {
    return (-this.count() / PER_TURN) * TAU;
  }
  /** How many puzzles are shown, with the part of one that is coming or going. */
  get shown(): number {
    const all = this.count();
    return clamp(all + (this.turn / TAU) * PER_TURN, 0, all);
  }
  /** It is turned back, or on its way. */
  get away(): boolean {
    return this.shown < this.count() - 0.5;
  }

  /** A hand on it, at this angle from its middle. False when it is in another. */
  take(hand: string, angle: number): boolean {
    if (this.hand !== null && this.hand !== "keys") return false;
    this.hand = hand;
    this.wants = null;
    this.from = angle;
    this.taken = this.turn;
    this.speed = 0;
    return true;
  }
  drag(angle: number): void {
    let by = angle - this.from;
    if (by > Math.PI) by -= TAU;
    if (by < -Math.PI) by += TAU;
    this.from = angle;
    this.taken += by;
    const [t, least] = [this.taken, this.least];
    const lean = (past: number): number => LEANS * (1 - Math.exp(-past / 0.9));
    this.turn = t > 0 ? lean(t) : t < least ? least - lean(least - t) : t;
  }
  /** Let go, still turning at `speed` radians a second. */
  letGo(speed: number): void {
    this.hand = null;
    this.wants = null;
    this.rest = 0;
    this.speed = clamp(speed, -26, 26);
  }
  /** Held by the keyboard where `shown` puzzles are, until `letGo`. */
  hold(shown: number): void {
    this.hand = "keys";
    this.speed = 0;
    this.wants = ((shown - this.count()) / PER_TURN) * TAU;
  }

  /** Whether it still moves, or will. */
  step(dt: number, still: boolean): boolean {
    if (this.wants !== null) {
      const by = this.wants - this.turn;
      this.turn += by * (still ? 1 : 1 - Math.exp(-dt * 7));
      return Math.abs(by) > 0.001;
    }
    if (this.hand !== null) return false;
    if (this.turn === 0 && this.speed === 0) return false;
    if (Math.abs(this.speed) > 0.35 && !still) {
      this.speed *= Math.exp(-dt * 1.15);
      this.turn += this.speed * dt;
      if (this.turn > 0) {
        this.speed *= Math.exp(-dt * 14);
        if (this.speed < 0.6) this.speed = 0;
      }
      if (this.turn < this.least) {
        this.turn = this.least;
        this.speed *= -0.25;
      }
      this.rest = 0;
      return true;
    }
    this.speed = 0;
    this.rest += dt;
    const rate =
      this.turn > 0 ? 9 : 3.4 * clamp((this.rest - WAITS) / WAITS, 0, 1);
    this.turn *= Math.exp(-dt * rate);
    if (Math.abs(this.turn) < 0.003) this.turn = 0;
    return true;
  }
}
