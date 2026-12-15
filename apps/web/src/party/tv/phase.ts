// Which phase the TV is in. The layout recomposes for each one (the lobby, the solve, a vote, a
// stall, the finish and the finished board after), so this is the one decision every part of the
// screen reads. Pure: the clock arrives as data (`now`, ms on the wall clock).
//
// The finish's bloom is the endgame's own phase machine (endgame/bloom.ts), timed here for a
// screen nobody touches: it draws on a finish this TV saw live, holds, then lifts.
import type { GameStatus } from "@crossy/protocol";
import { bloomStart, bloomStep, LIFT_MS } from "../../endgame/bloom";
import type { BloomPhase } from "../../endgame/bloom";

export type TvPhase =
  "lobby" | "solving" | "vote" | "stall" | "finish" | "rest";

/** A room with no new letter for this long has stalled. */
export const STALL_MS = 60_000;
/** How long the finish holds the screen before the finished board rests. */
export const FINISH_MS = 10_000;
/** The bloom's rise, then its hold at full colour, before it lifts off the board. */
export const BLOOM_UP_MS = 350;
export const BLOOM_HOLD_MS = 2_400;

export interface PhaseInputs {
  readonly status: GameStatus;
  /** A letter has landed: the room's first fill, or a letter standing on the board. */
  readonly started: boolean;
  /** A check vote is open. */
  readonly voteOpen: boolean;
  /** When the last letter landed, or this TV began watching (ms); null before any letter. */
  readonly lastLetterAt: number | null;
  /** When this TV saw the finish land live (ms); null for a room it opened finished. */
  readonly finishSeenAt: number | null;
  readonly now: number;
}

export function tvPhase(i: PhaseInputs): TvPhase {
  if (i.status === "completed")
    return i.finishSeenAt !== null && i.now - i.finishSeenAt < FINISH_MS
      ? "finish"
      : "rest";
  if (i.status === "abandoned") return "rest";
  if (!i.started) return "lobby";
  if (i.voteOpen) return "vote";
  if (i.lastLetterAt !== null && i.now - i.lastLetterAt >= STALL_MS)
    return "stall";
  return "solving";
}

/**
 * The bloom at `now`, for a finish seen at `finishSeenAt` (null: the room opened finished, and
 * never blooms). Under Reduce Motion the bloom is a still: it holds at full and cuts away, with no
 * rise and no lift.
 */
export function tvBloom(
  finishSeenAt: number | null,
  now: number,
  reduced: boolean,
): BloomPhase {
  let phase = bloomStart(finishSeenAt !== null, true);
  if (finishSeenAt === null) return phase;
  const t = now - finishSeenAt;
  if (t >= BLOOM_UP_MS + BLOOM_HOLD_MS)
    phase = bloomStep(phase, { kind: "beat", settled: true });
  if (reduced || t >= BLOOM_UP_MS + BLOOM_HOLD_MS + LIFT_MS)
    phase = bloomStep(phase, { kind: "lifted" });
  return phase;
}
