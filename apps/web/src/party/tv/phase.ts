// Which phase the TV is in. The layout recomposes for each one (the lobby, the solve, a vote, a
// stall, the finish and the finished board after), so this is the one decision every part of the
// screen reads. Pure: the clock and the letters arrive as data (ms on the wall clock).
//
// A stall is calm both ways. The quiet it takes scales with the grid, since a big grid's hard clue
// is a longer think than a mini's, and once the TV has handed its screen to the open clues, only
// sustained typing hands it back: one stray letter does not flip the screen, only for the quiet to
// flip it again a minute later.
//
// The finish's bloom is the endgame's own phase machine (endgame/bloom.ts), timed here for a
// screen nobody touches: it draws on a finish this TV saw live, holds, then lifts.
import type { GameStatus } from "@crossy/protocol";
import { bloomStart, bloomStep, LIFT_MS } from "../../endgame/bloom";
import type { BloomPhase } from "../../endgame/bloom";

export type TvPhase =
  "lobby" | "solving" | "vote" | "stall" | "finish" | "rest";

/** A stall's quiet: half a minute, six seconds more for each square of the grid's longer side. */
const STALL_BASE_MS = 30_000;
const STALL_PER_ROW_MS = 6_000;
/** However large the grid, three minutes of quiet is a stall. */
const STALL_MAX_MS = 180_000;
/** Letters that hand the board back after a stall, and the window they must land in. */
export const WAKE_LETTERS = 3;
export const WAKE_WINDOW_MS = 30_000;
/** How long the finish holds the screen before the finished board rests. */
export const FINISH_MS = 10_000;
/** The bloom's rise, then its hold at full colour, before it lifts off the board. */
export const BLOOM_UP_MS = 350;
export const BLOOM_HOLD_MS = 2_400;

/**
 * How long a room goes without a letter before it has stalled: about a minute for a 5 by 5 mini,
 * two for a 15 by 15 daily, two and a half for a 21 by 21, never more than three. Keyed to the
 * grid's size, not to the squares still open, so the threshold never moves under the room, and
 * the last clues, the hardest, get as long a think as the first.
 */
export function stallMs(cols: number, rows: number): number {
  return Math.min(
    STALL_MAX_MS,
    STALL_BASE_MS + STALL_PER_ROW_MS * Math.max(cols, rows),
  );
}

/** The room's quiet as this TV saw it: a fold over the letters, from when it began watching. */
export interface Quiet {
  /** When the last letter landed (or was erased), or this TV began watching (ms). */
  readonly lastAt: number;
  /** A stall began and typing has not yet picked up: the open clues hold the screen. */
  readonly held: boolean;
  /** While held, the newest letters since the stall began, oldest first, at most WAKE_LETTERS. */
  readonly since: readonly number[];
}

/** The quiet of a TV that began watching at `at`. */
export function quietFrom(at: number): Quiet {
  return { lastAt: at, held: false, since: [] };
}

/**
 * Fold one live letter (a fill or an erasure, the room's activity) landing at `at` into the quiet.
 * `started`: the room had a letter before this one. The room's first letter only starts the
 * clock, so a lobby that waited a long while is never a stall.
 */
export function noteLetter(
  q: Quiet,
  at: number,
  started: boolean,
  stall: number,
): Quiet {
  if (!started) return quietFrom(at);
  const held = q.held || at - q.lastAt >= stall;
  if (!held) return quietFrom(at);
  const since = [...q.since, at].slice(-WAKE_LETTERS);
  const first = since[0] ?? at;
  return since.length === WAKE_LETTERS && at - first <= WAKE_WINDOW_MS
    ? quietFrom(at)
    : { lastAt: at, held: true, since };
}

/** The room has stalled at `now`: held by an earlier quiet, or quiet for the grid's threshold. */
export function stalledAt(q: Quiet, now: number, stall: number): boolean {
  return q.held || now - q.lastAt >= stall;
}

export interface PhaseInputs {
  readonly status: GameStatus;
  /** A letter has landed: the room's first fill, or a letter standing on the board. */
  readonly started: boolean;
  /** A check vote is open. */
  readonly voteOpen: boolean;
  /** The room's quiet, folded from the letters this TV saw land. */
  readonly quiet: Quiet;
  /** The grid's stall threshold (stallMs). */
  readonly stallMs: number;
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
  if (stalledAt(i.quiet, i.now, i.stallMs)) return "stall";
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
