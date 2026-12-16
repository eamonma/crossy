// Where the party TV's board stands still on a moment (design/post-game/ENDGAME-SURFACE.md 2.8,
// "The TV stages"): on a wrong letter, a writing over and a check, the board stops on the wrong
// state for FREEZE before it is put right, so a room watching from the sofa sees it. A phone's
// board never stops. Pure: a pick and the log in, a position out.
//
// It reads a pick's `kind` and squares to find the wrong state, and nothing else: which moment is
// told stays the server's.
import type { PlayLog } from "./playLog";
import type { WirePick } from "./wire";

/** The kinds whose moment shows a wrong state on the board. */
export const STILL_KINDS: ReadonlySet<string> = new Set([
  "wrong-letter",
  "written-over",
  "check",
]);

/**
 * The position (keystrokes landed) the board stands still at for `pick`, or null for a kind that
 * never stops the board, or a wrong state the log never shows:
 *
 *   a wrong letter   just before the keystroke that put it right lands
 *   a writing over   once the last square is written over, before any is put back
 *   a check          as the vote marks the board, before a marked square is put right
 */
export function stillAt(pick: WirePick, log: PlayLog): number | null {
  if (!STILL_KINDS.has(pick.kind)) return null;
  const close = log.landedBy(pick.atSeconds);
  if (pick.kind !== "wrong-letter") return close;
  const cell = pick.cells[0];
  if (cell === undefined) return null;
  const ev = log.events;
  let fix = close - 1;
  while (fix >= 0 && ev[fix]!.cell !== cell) fix--;
  if (fix < 0) return null;
  const wrong = log.standing(cell, fix);
  return wrong !== null && wrong.value !== null && !wrong.correct ? fix : null;
}
