// The finish wake in the endgame's replay. When playback arrives at the finish by playing (the frame
// the last square lands), the same wake as a live finish plays on the replay's board: the black
// square beside that square opens its eyes, looks at it, holds and closes. Every watch through to
// the finish wakes him (the owner's ruling of 2026-12-14), the second as the first and after a live
// wake; never on a scrub or a step, never under Reduce Motion. wakeChooser.ts still picks the block
// and the look; this decides when.
import { finishWake } from "./wakeChooser";
import type { Wake, WakeBoard } from "./wakeChooser";

/** One frame of the replay, as the endgame's player draws it (endgame/player.ts `Frame`). */
export interface ReplayMoment {
  /** Play is running on its clock: not a drag, a glide, a step or Story. */
  readonly playing: boolean;
  /** At rest on the finish play itself arrived at: the final hold, never one stepped onto. */
  readonly finish: boolean;
  /** Keystrokes landed. */
  readonly pos: number;
}

/**
 * Reads the replay frame by frame for the one edge that counts: play, running short of the
 * finish, lands the last square. A scrub, a step, a pause's glide forward or a key's landing can
 * all reach the finish too, but none of them is play, so none arrives.
 */
export class FinishArrival {
  private short = false;
  constructor(private readonly count: number) {}

  /** True on the frame playback arrives at the finish by playing. */
  see(m: ReplayMoment): boolean {
    const there = this.count > 0 && m.pos >= this.count - 1e-6;
    // A frame can end play and settle at rest in one tick: the final hold is play's own arrival.
    const arrived = this.short && there && (m.playing || m.finish);
    this.short = m.playing && !there;
    return arrived;
  }
}

export interface ReplayWakeInput {
  /** FinishArrival said so on this frame. */
  readonly arrived: boolean;
  readonly reduce: boolean;
  /** The last square filled: the log's last keystroke's square. */
  readonly finalCell: number | null;
  readonly board: WakeBoard;
}

/** Whether he wakes now, and where: on every arrival, never under Reduce Motion. */
export function replayWake(input: ReplayWakeInput): Wake | null {
  if (!input.arrived) return null;
  return finishWake({
    bloom: true,
    finalCell: input.finalCell,
    reduce: input.reduce,
    board: input.board,
  });
}
