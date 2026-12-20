// The hidden looks' unlock: Crosstopher at the foot of the Colours rows, tapped five times, each
// tap within two seconds of the last. A longer pause starts the count again. Pure: the caller
// passes the time, so the rule is tested without a clock.
import type { ExprName } from "../../crosstopher/rig";

export const UNLOCK_TAPS = 5;
export const UNLOCK_WINDOW_MS = 2000;

/** Taps so far in the current run, and when the last landed. */
export interface Taps {
  readonly count: number;
  readonly at: number | null;
}

export const NO_TAPS: Taps = { count: 0, at: null };

/** One tap at `now` (ms). Past the window the run starts again at this tap. */
export function tapCrosstopher(taps: Taps, now: number): Taps {
  const inRun = taps.at !== null && now - taps.at <= UNLOCK_WINDOW_MS;
  return {
    count: inRun ? Math.min(taps.count + 1, UNLOCK_TAPS) : 1,
    at: now,
  };
}

/** His face after `count` taps: watching at rest, more uneasy each tap, away on the fifth. The
 *  same run on iOS and Android. */
const FACES: readonly ExprName[] = [
  "watching",
  "curious",
  "side-eye",
  "worried",
  "shy",
  "away",
];

export function expressionAfter(count: number): ExprName {
  return FACES[Math.max(0, Math.min(count, FACES.length - 1))]!;
}

/** His face with no taps running: watching, or looking away while the hidden looks are out. */
export function restingFace(unlocked: boolean): ExprName {
  return unlocked ? "away" : "watching";
}
