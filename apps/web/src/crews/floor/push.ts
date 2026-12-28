// A puzzle in the hand is pressed until it gives, and then it opens. A press that is let go early kicks it
// and says what holding on would do. One the reader has no seat in gives a little and stops, hard. Pure.
import { spring } from "./motion";

/** Seconds of pressing until it gives, and how far one goes that does not. */
const GIVES = 0.8;
const CLOSED = 0.4;

export class Push {
  /** 0 nothing, 1 it gives. */
  effort = 0;
  /** What presses it now. */
  by: "hold" | "pinch" | "wheel" | null = null;
  /** It has come as far as it will and gone hard. */
  stuck = false;
  private speed = 0;

  /** A short press. */
  kick(): void {
    this.speed += 8;
    this.effort = Math.max(this.effort, 0.03);
  }
  /** Two fingers coming apart or a wheel, as far as this. */
  to(by: "pinch" | "wheel", effort: number): void {
    this.by = by;
    this.effort = Math.min(1, Math.max(0, effort));
  }
  /** It goes home, and lets go of what pressed it. */
  eases(effort: number): void {
    this.end();
    this.effort = effort;
  }
  end(): void {
    this.effort = this.speed = 0;
    this.by = null;
    this.stuck = false;
  }
  /** `opens` for a puzzle the reader has a seat in. "gives" once, when it does; "stuck" once, when it will not. */
  step(dt: number, opens: boolean, still: boolean): "gives" | "stuck" | null {
    const most = opens ? 1 : CLOSED;
    if (this.by === "hold") {
      this.speed = 0;
      this.effort += dt / GIVES;
    } else if (this.by === null && this.effort > 0) {
      [this.effort, this.speed] = spring(
        this.effort,
        this.speed,
        0,
        2.5,
        still ? 1 : 0.6,
        dt,
      );
      // However hard it is kicked it does not open by that.
      this.effort = Math.min(0.75 * most, this.effort);
      if (
        this.effort < 0 ||
        (this.effort < 0.002 && Math.abs(this.speed) < 0.02)
      )
        this.effort = this.speed = 0;
    }
    this.effort = Math.min(this.effort, most);
    if (opens) return this.effort >= 1 ? "gives" : null;
    const was = this.stuck;
    this.stuck = this.effort >= CLOSED;
    return this.stuck && !was ? "stuck" : null;
  }
  /** Something is still to be drawn. */
  get moves(): boolean {
    return this.effort > 0 && !this.stuck;
  }
  /** How much larger it is held for it. */
  get swell(): number {
    return (
      1 + (0.16 * (1 - Math.exp(-1.7 * this.effort))) / (1 - Math.exp(-1.7))
    );
  }
}
