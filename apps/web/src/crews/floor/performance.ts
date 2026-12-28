// The whole floor performs: every puzzle the crew ever solved, one after another in the order they were, each
// square in its person's colour, and at the end all of those squares together make one of the crew's animals.
// Pure: how each slab stands at a moment of it.
import { clamp, smooth } from "./math";

/** The puzzles are flat once the table is a fifth of its way up. */
const FLAT_BY = 5;

export class Performance {
  private t = 0;
  /** 1 while it goes on, and quickly 0 once somebody touches the floor. */
  private k = 1;
  private over = false;
  /** When the playing starts and how long the row of them takes. */
  private readonly from = 1.05;
  private readonly row: number;
  private readonly one: number;
  private readonly ends: number;
  get started(): boolean {
    return this.t > 0;
  }
  /** Puzzles that have begun, for the sound. */
  begun = 0;

  /** `calm` for less motion: nothing turns over, and the picture comes and goes. */
  constructor(
    private readonly count: number,
    private readonly calm = false,
  ) {
    this.row = clamp(count * 0.32, 0.6, 8.6);
    this.one = count < 30 ? 2.5 : 1.9;
    this.ends = calm ? 0.1 : this.from + this.row + this.one + 0.25;
  }
  stop(): void {
    this.over = true;
  }
  get stopped(): boolean {
    return this.over;
  }
  step(dt: number): boolean {
    this.t += dt;
    if (this.over) this.k = Math.max(0, this.k - dt * 3.6);
    const before = this.begun;
    if (!this.over)
      this.begun = clamp(
        Math.floor(((this.t - this.from) / this.row) * this.count) + 1,
        before,
        this.count,
      );
    return this.k > 0 && this.t < this.ends + (this.pictures ? 3.5 : 0.4);
  }
  /** A picture wants enough slabs to be made out in. */
  private get pictures(): boolean {
    return this.count >= 60;
  }
  /** How much of the last picture there is. */
  get picture(): number {
    if (!this.pictures) return 0;
    const t = this.t - this.ends;
    return smooth(0, 1.0, t) * (1 - smooth(2.6, 3.3, t)) * this.k;
  }
  /**
   * Slab `i` of the row: how far its puzzle is in, how high it stands, and how far it has turned over.
   * `covered` is how far up the table is. It comes up only when somebody has stopped all this, and then every
   * puzzle is flat before the table is over it.
   */
  slab(
    i: number,
    covered = 0,
  ): { at: number; settle: number; up: number; flip: number } {
    const w = i / Math.max(1, this.count - 1);
    if (this.calm) return { at: 1, settle: 1, up: 0, flip: 0 };
    // First they turn over in one wave from the table, and come round with nothing on them.
    const turns = clamp((this.t - w * 0.62) / 0.62, 0, 1);
    const eased = turns * turns * (3 - 2 * turns);
    const begins = this.from + w * this.row;
    const plays = clamp((this.t - begins) / this.one, 0, 1);
    const blank = turns > 0.5;
    // Quick at first and slower near the end, as somebody solving is not.
    const at = blank ? 1 - (1 - plays) ** 1.6 : 1;
    const rests = smooth(0, 0.5, this.t - begins - this.one);
    const bump = Math.sin(Math.PI * clamp((this.t - begins) / 0.62, 0, 1));
    const { k } = this;
    const free = k * clamp(1 - covered * FLAT_BY, 0, 1);
    return {
      at: 1 - (1 - at) * k,
      settle: blank ? 1 - (1 - rests) * k : 1,
      up: (Math.sin(Math.PI * turns) * 0.62 + bump * 0.2) * free,
      flip: turns < 1 ? eased * Math.PI * 2 * free : 0,
    };
  }
}
