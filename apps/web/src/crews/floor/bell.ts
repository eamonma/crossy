// A desk bell, as on a hotel's counter: a dome on a round foot with a button on top. It stands by itself at the
// foot of the screen, near a thumb, and turns the sound on and off. A mark cut into its foot says which. Pure.
import type { Frame } from "./camera";
import { TAU } from "./math";
import { spring } from "./motion";

export interface BellPlace {
  /** The middle of its foot on the screen, and the foot's radius. */
  readonly x: number;
  readonly y: number;
  readonly r: number;
  /** Right of this and below that is the bell's, and nothing else stands there. */
  readonly keeps: { readonly x0: number; readonly y0: number };
}

/** Its radius, and how far it is from the screen's edges and from the card's middle. */
const R = { phone: 36, wide: 42 };
const OFF = 8;
/** How far it reaches up the screen from the middle of its foot, in its radii. */
export const TALL = 1.58;
const BESIDE = 214;

export function bellAt({ w, h }: Frame): BellPlace {
  const r = w < 620 ? R.phone : R.wide;
  const x = Math.min(w - r - OFF, w / 2 + BESIDE);
  // It is seen half from the side, so its foot is a low oval, and all of its height is above that.
  const y = h - r * 0.5 - OFF - 8;
  return { x, y, r, keeps: { x0: x - r - OFF, y0: y - r * TALL - OFF } };
}

export class Bell {
  /** How far down the button is, 0 to 1, and a finger on it. */
  down = 0;
  pressed = false;
  /** How it rocks while it rings, in radians. */
  shivers = 0;
  private downV = 0;
  private shiversV = 0;

  constructor(public sounds: boolean) {}

  ring(on: boolean): void {
    this.sounds = on;
    if (on) this.shiversV = 1.9;
  }

  /** False once nothing moves. */
  step(dt: number, still: boolean): boolean {
    const to = this.pressed ? 1 : 0;
    [this.down, this.downV] = spring(
      this.down,
      this.downV,
      to,
      this.pressed ? 14 : 7,
      still || this.pressed ? 1 : 0.5,
      dt,
    );
    const goes = Math.abs(this.down - to) + Math.abs(this.downV) * 0.02 > 0.004;
    if (!goes) [this.down, this.downV] = [to, 0];
    this.shiversV +=
      (-((TAU * 9) ** 2) * this.shivers - 9 * this.shiversV) * dt;
    this.shivers += this.shiversV * dt;
    const rings =
      Math.abs(this.shivers) + Math.abs(this.shiversV) * 0.02 > 0.0015;
    if (!rings || still) this.shivers = this.shiversV = 0;
    return goes || (rings && !still);
  }
}
