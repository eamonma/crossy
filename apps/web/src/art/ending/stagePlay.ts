// A show as it plays on one screen (PROTOCOL.md section 12, "A show"): how far its one clock has come. Where
// everything is at that moment is for @crossy/stage to say, and for whoever draws it to ask (StagedBoard.tsx).
import { Copy } from "@crossy/copy/web";
import type { Show } from "@crossy/protocol/stage";
import { lengthOf, soundsOf, stillOf } from "@crossy/stage";
import type { Heard } from "@crossy/stage";
import type { EndingPart } from "./part";

export class StagePlay implements EndingPart {
  /** How long ago it began. */
  ms = 0;
  /** It stands at the one moment that it names and does not play. */
  held = false;
  readonly moves = true;
  readonly length: number;
  /** The last is the chord that it comes home on, as it ends. */
  readonly sounds: readonly Heard[];

  constructor(readonly show: Show) {
    this.length = lengthOf(show);
    this.sounds = soundsOf(show);
  }

  /** Every letter is back in its place by then, so the finish need not wait. */
  tail(): number {
    return 0;
  }
  /** A show does not say what it is of. */
  get words(): readonly string[] {
    return [Copy.solve.ending.show];
  }
  get done(): boolean {
    return this.ms >= this.length;
  }
  async rewind(): Promise<void> {
    this.ms = 0;
    this.held = false;
  }
  async hold(): Promise<void> {
    this.ms = stillOf(this.show);
    this.held = true;
  }
  /** True when it came any further. */
  tick(ms: number): boolean {
    const was = this.ms;
    this.ms = Math.min(ms, this.length);
    return this.ms !== was;
  }
  close(): void {}
}
