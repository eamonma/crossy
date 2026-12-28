// A puzzle held up in the crystal, turned by a finger: to the left its squares come off again, last first,
// and to the right it goes over and shows its back, and from there on round or back as it came. The rules are
// design/crews/PUZZLE-IN-HAND.md's. Pure.
import { NUMBERS } from "@crossy/long-player";
import { TAU, clamp, mix } from "./math";
import { spring, swept } from "./motion";

/** How far it is turned for all of a puzzle to go, and past where it goes over. */
const TAKES = 1.05;
const OVER = 0.8;
/** How far off its back it leaves that, either way. Nearer than this there is its sheen to be played with. */
const LEAVES = 1;
/** How much of a second a throw is worth of where it is going. */
const THROWS = 0.16;
/** How far a finger tips it either way. */
const { tips: TIPS } = NUMBERS.hand;
/** Turned less than this it is only held crooked. */
const SLACK = 0.04;
/** Taken with all of its squares on and no further left than this, they are counted off from there. */
const MOST_FLAT = 0.5;
/** Taken up it swings this far past flat, sixteen degrees, and is there after so many seconds. */
const SWINGS = (16 / 180) * Math.PI;
const SWING_PEAKS = 0.24;
/** Turned no further than this it swings when it is caught on its way home. */
const NEARLY_FLAT = 0.35;
/** How quickly it comes back from that, and from a hand. */
const SWING_HOME_HZ = 1.8;
const HOME_HZ = 1.5;

export class Tilt {
  /** Round its own upright, 0 with its front to the reader; and then tipped about the reader's level line. */
  a = 0;
  b = 0;
  /** A finger has it. */
  held = false;
  va = 0;
  vb = 0;
  private to = 0;
  /** Where its squares are counted off from: flat, or a little left of that where it was taken with all of them. */
  private flat = 0;
  /** Seconds into its swing on the way to the hand, and how it was turned when that began. */
  private arriving: number | null = null;
  private arrivedFrom = 0;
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
    const off = this.flat - SLACK - this.a;
    return off > 0 ? Math.max(0, 1 - off / (TAKES - SLACK)) : null;
  }

  level(): void {
    Object.assign(this, { a: 0, b: 0, va: 0, vb: 0, to: 0, held: false });
    this.flat = 0;
    this.swings = false;
    this.arriving = null;
  }
  /**
   * It is taken up. On its way it swings past flat and settles, so that it is seen to have another side. It is
   * part of coming to the hand, and a finger takes it over at any moment. One that is caught on its way home and is
   * still far round only comes to its front from there.
   */
  arrives(): void {
    this.letsGo();
    this.to = 0;
    if (Math.abs(this.a) >= NEARLY_FLAT) return;
    this.arriving = 0;
    this.arrivedFrom = this.a;
  }
  /** On its way back to its place, face up. */
  right(): void {
    this.letsGo();
    this.goesTo(0);
  }
  private letsGo(): void {
    this.arriving = null;
    this.swings = false;
    this.held = false;
  }
  /**
   * To this side by the shortest way from where it is and is going. The same turn is said by another number, so
   * nothing is seen of that. A half turn either way is as short, and it goes over to the right and back as it came.
   */
  private goesTo(side: number): void {
    const off = (this.a + this.va * 0.05 - side) / TAU;
    this.a -= Math.round(off + (side > 0 ? 0.001 : -0.001)) * TAU;
    this.to = side;
    this.flat = 0;
  }
  /** `at` is how much of the puzzle is in. */
  take(at = 1): void {
    this.letsGo();
    this.held = true;
    // On its way on round, with all of its squares, it is still the far side that the finger has.
    if (at === 1 && this.a < -MOST_FLAT) this.a += TAU;
    this.from = { a: this.a, b: this.b };
    this.flat = at === 1 ? clamp(this.a, -MOST_FLAT, 0) : 0;
  }
  /** The finger has gone this far, in pixels, on glass of this radius. Its skin goes with the finger. */
  drag(x: number, y: number, r: number): void {
    const least = this.flat - TAKES - 0.12;
    this.a = clamp(this.from.a + x / (r * 0.92), least, TAU);
    this.b = clamp(this.from.b + y / (r * 1.5), -TIPS, TIPS);
    this.va = this.vb = 0;
  }
  /** Let go at so many pixels a second, across and down. It goes on at that to whichever side it is making for. */
  letGo(vx: number, vy: number, r: number): void {
    this.held = false;
    const on = this.a + (vx / r) * THROWS;
    if (this.shows === null) {
      this.va = clamp(vx / (r * 0.92), -14, 14);
      this.vb = clamp(vy / (r * 1.5), -8, 8);
    }
    if (this.a > 0 && on > Math.PI + LEAVES) {
      // On round, and it is the front that comes next.
      this.a -= TAU;
      this.to = 0;
      return;
    }
    const goesOver = on > (this.over ? Math.PI - LEAVES : OVER);
    this.to = this.a > 0 && goesOver ? Math.PI : 0;
  }
  turnOver(): void {
    this.letsGo();
    this.goesTo(this.over ? 0 : Math.PI);
  }

  /** `at` is how much of the puzzle is in: played back, the glass comes round as the squares do. */
  step(dt: number, at: number, still: boolean): boolean {
    if (this.held) return false;
    if (this.arriving !== null && !still) {
      this.arriving += dt;
      const t = Math.min(1, this.arriving / SWING_PEAKS);
      const was = this.a;
      this.a = mix(this.arrivedFrom, SWINGS, swept(t));
      this.va = t < 1 ? (this.a - was) / dt : 0;
      if (t === 1) {
        this.arriving = null;
        this.swings = true;
      }
      return true;
    }
    this.arriving = null;
    const { to } = this;
    // Where it is with so many squares in. Turned no further than that it has nothing to wait for.
    const waits = this.flat - (1 - at) * (TAKES - SLACK) - SLACK;
    if (this.a < waits && at < 1 && to === 0) {
      this.a = Math.min(this.a + dt * 3, waits);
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
