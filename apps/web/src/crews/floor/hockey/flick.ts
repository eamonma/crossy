// A flick, and not a drag: all the asking there is for air hockey (design/crews/AIR-HOCKEY.md, "The way in"). A hand
// that brings the glass to a puzzle slows down there, and one that flicks it leaves while it is still going. Pure.
import { NUMBERS } from "@crossy/air-hockey";

const { flick: F } = NUMBERS.door;

/** Seconds: a hand that has said nothing for so long has stopped, and a speed over less than this is none. */
const STOPPED = 0.05;
const LEAST = 0.008;

export class Flick {
  /** Where the hand has been for a moment, and when, in seconds. */
  private trail: (readonly [x: number, y: number, when: number])[] = [];
  private fastest = 0;
  /** The glass goes on by one now. */
  goesOn = false;

  comes(): void {
    this.trail = [];
    this.fastest = 0;
    this.goesOn = false;
  }
  /** The hand is here, in pixels. */
  goes(x: number, y: number, when: number): void {
    const { trail } = this;
    trail.push([x, y, when]);
    while (trail.length > 2 && when - trail[1]![2] >= F.over) trail.shift();
    if (when - trail[0]![2] < F.over * 0.6) return;
    this.fastest = Math.max(this.fastest, this.speed);
  }
  /** Pixels a second over that moment. */
  private get speed(): number {
    const [first, last] = [this.trail[0], this.trail.at(-1)];
    if (first === undefined || last === undefined) return 0;
    const time = last[2] - first[2];
    if (time < LEAST) return 0;
    return Math.hypot(last[0] - first[0], last[1] - first[1]) / time;
  }
  /**
   * It lets go. Whether that was a flick, by its own measure of both speeds: the one the floor sends its glass on with
   * is evened out over the last of the way, and is still high in a hand that has all but stopped.
   */
  leaves(when: number): boolean {
    const last = this.trail.at(-1)?.[2] ?? -Infinity;
    const speed = when - last < STOPPED ? this.speed : 0;
    this.goesOn = speed >= F.least && speed >= this.fastest * F.share;
    return this.goesOn;
  }
}
