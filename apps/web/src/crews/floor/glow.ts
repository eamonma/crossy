// The light in the crystal: how strong it is, how far it reaches, and its colour, which is that of the puzzle
// it stands on. Low by itself; over the whole floor once when somebody arrives, and while the floor plays.
// Pure.
import type { V3 } from "./math";
import { spring } from "./motion";

/** Its colour with nothing under it. */
export const PLAIN: V3 = [1, 0.93, 0.8];

export class Glow {
  strength = 0;
  /** 0 beside itself, 1 the whole floor. */
  reach = 0;
  tone: V3 = PLAIN;
  private lit = false;
  private strengthV = 0;
  private reachV = 0;

  light(): void {
    this.lit = true;
  }
  /** `wide` while it lights the whole floor. False once nothing changes. */
  step(dt: number, wide: boolean, under: V3 | null, still: boolean): boolean {
    const [lit, out] = [this.lit ? 1 : 0, wide ? 1 : 0];
    [this.strength, this.strengthV] = spring(
      this.strength,
      this.strengthV,
      lit,
      0.9,
      still ? 1 : 0.9,
      dt,
    );
    [this.reach, this.reachV] = spring(
      this.reach,
      this.reachV,
      out,
      wide ? 0.75 : 0.5,
      still ? 1 : 0.95,
      dt,
    );
    let busy =
      Math.abs(this.strengthV) +
        Math.abs(this.strength - lit) +
        Math.abs(this.reachV) +
        Math.abs(this.reach - out) >
      0.004;
    if (!busy || still) {
      busy = busy || this.strength !== lit || this.reach !== out;
      [this.strength, this.reach] = [lit, out];
      this.strengthV = this.reachV = 0;
    }
    const to = under ?? PLAIN;
    const e = still ? 1 : 1 - Math.exp(-dt * 6);
    const toward = (k: 0 | 1 | 2): number =>
      this.tone[k] + (to[k] - this.tone[k]) * e;
    const next: V3 = [toward(0), toward(1), toward(2)];
    const far =
      Math.abs(to[0] - next[0]) +
      Math.abs(to[1] - next[1]) +
      Math.abs(to[2] - next[2]);
    this.tone = far > 0.004 ? next : to;
    return busy || far > 0.004;
  }
}
