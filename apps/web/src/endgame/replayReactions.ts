// The room's recorded reactions in the replay (PROTOCOL.md sections 9 and 12; DESIGN.md D34): the
// cue that says which of them play on a frame. Pure: frames and wall milliseconds in, reactions
// out. The hook that draws them is useReplayReactions.ts.
//
// The replay does not run on the solve clock: the board advances one keystroke at a time on the
// Metronome (clock.ts), so a reaction is placed on the board's own axis instead, its position in
// keystrokes landed. One made after keystroke k plays once keystroke k has landed (position k + 1)
// and as far into the step to the next one as it was into the solve's gap. One made before the
// first keystroke plays halfway into the first step. The curtain call, the reactions made after
// the last keystroke, plays after the finish lands, on the wall clock: each at its solve seconds
// past the end, divided by the replay's speed.
//
// Reactions play only as the play runs forward at its own pace. A frame that jumps (a scrub, a
// step, a seek, a tab coming back from the background), a play held at double speed, and anything
// but play skip what they pass over: nothing queues up to land late, and nothing piles up.
import type { WireReaction } from "./wire";

/** What the cue reads off one frame of the player. */
export interface CueFrame {
  /** The board's position, keystrokes landed. */
  readonly pos: number;
  /** Forward play at its own pace. */
  readonly playing: boolean;
  /** Held at double speed: reactions are skipped, not hurried. */
  readonly boosted: boolean;
  /** At rest on the finish that play itself arrived at: the curtain call goes on. */
  readonly finish: boolean;
  /** Play seconds a wall second. */
  readonly rate: number;
}

/** The play's keystrokes as the cue needs them: their solve-clock times and the solve length. */
export interface CueLog {
  readonly events: readonly { readonly atSeconds: number }[];
  readonly durationSeconds: number;
}

/** The longest wall gap between two frames that still counts as play passing, not a jump. */
export const CUE_FRAME_GAP_MS = 250;

/** Where a reaction made before the first keystroke plays: halfway into the first step. */
const BEFORE_FIRST = 0.5;

/** The most of a step a reaction may sit into it: it always plays before the next keystroke. */
const STEP_MOST = 0.999;

/** A reaction's place on the board's axis, in keystrokes landed. */
export function reactionPosition(log: CueLog, r: WireReaction): number {
  if (r.afterEvent < 0) return BEFORE_FIRST;
  const at = log.events[r.afterEvent]?.atSeconds ?? 0;
  const next = log.events[r.afterEvent + 1]?.atSeconds;
  if (next === undefined || next <= at) return r.afterEvent + 1;
  const into = Math.min(
    STEP_MOST,
    Math.max(0, (r.atSeconds - at) / (next - at)),
  );
  return r.afterEvent + 1 + into;
}

export class ReplayCue {
  /** The reactions during the solve, by position. */
  private readonly during: { readonly p: number; readonly r: WireReaction }[];
  /** The curtain call, by its solve seconds past the end. */
  private readonly curtain: { readonly s: number; readonly r: WireReaction }[];
  private readonly count: number;
  private prevPos: number | null = null;
  private lastWall: number | null = null;
  /** When the finish landed in play, at what rate, and how far the curtain call has played. */
  private call: { start: number; rate: number; next: number } | null = null;

  constructor(log: CueLog, reactions: readonly WireReaction[]) {
    this.count = log.events.length;
    const last = this.count - 1;
    this.during = reactions
      .filter((r) => this.count === 0 || r.afterEvent < last)
      .map((r) => ({ p: reactionPosition(log, r), r }))
      .sort((a, b) => a.p - b.p);
    this.curtain = reactions
      .filter((r) => this.count > 0 && r.afterEvent >= last)
      .map((r) => ({ s: Math.max(0, r.atSeconds - log.durationSeconds), r }))
      .sort((a, b) => a.s - b.s);
  }

  /** Whether there is anything to play at all. */
  get empty(): boolean {
    return this.during.length === 0 && this.curtain.length === 0;
  }

  /** The reactions that play on this frame, in playing order. */
  step(frame: CueFrame, wallMs: number): WireReaction[] {
    const jumped =
      this.lastWall === null || wallMs - this.lastWall > CUE_FRAME_GAP_MS;
    this.lastWall = wallMs;
    const out: WireReaction[] = [];

    if (frame.playing) {
      const prev = this.prevPos;
      this.prevPos = frame.pos;
      const passing =
        prev !== null && !jumped && !frame.boosted && frame.pos >= prev;
      if (passing) {
        for (const { p, r } of this.during)
          if (p > prev && p <= frame.pos) out.push(r);
      }
      // The finish lands in play: the curtain call starts on the wall clock.
      if (
        frame.pos >= this.count &&
        this.call === null &&
        this.curtain.length > 0
      ) {
        this.call = {
          start: wallMs,
          rate: Math.max(frame.rate, 0.01),
          next: 0,
        };
      } else if (frame.pos < this.count) {
        this.call = null;
      }
    } else {
      this.prevPos = null;
      if (!frame.finish) this.call = null;
    }

    if (this.call !== null) {
      const played = ((wallMs - this.call.start) / 1000) * this.call.rate;
      const skip = jumped || frame.boosted;
      while (this.call.next < this.curtain.length) {
        const due = this.curtain[this.call.next]!;
        if (due.s > played) break;
        if (!skip) out.push(due.r);
        this.call.next += 1;
      }
    }
    return out;
  }
}
