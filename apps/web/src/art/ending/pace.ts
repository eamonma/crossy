// Whether a device keeps up with what moves on a board. Where it cannot it is given fewer points to paint, and all of
// them again once things rest.

/** A frame that took this long was late, and after so many on end the device cannot keep up. */
const LATE_MS = 26;
const LATE_FRAMES = 5;
/** Then there are this many points along a side for each of the screen's. */
const FEWER = 0.6;

export class Pace {
  /** Points along a side for each of the screen's. */
  fine = 1;
  private late = 0;
  private last = 0;

  /** One more frame was painted. True when `fine` is another from now on. */
  frame(rests: boolean): boolean {
    const now = performance.now();
    this.late = now - this.last > LATE_MS && this.last > 0 ? this.late + 1 : 0;
    this.last = now;
    const fine = rests ? 1 : this.late >= LATE_FRAMES ? FEWER : this.fine;
    const changed = fine !== this.fine;
    this.fine = fine;
    return changed;
  }
}
