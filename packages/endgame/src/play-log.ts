// The play log (design/post-game/ENDGAME.md sections 4, 7.1 and 8; the
// vectors/endgame/play-log.json family). One projection of a completed game's keystrokes:
// each keystroke on the solve clock with whether it was correct and whether it placed its
// square, and one row for each keystroke that finished a word. It is the body of
// GET /games/{id}/keystrokes.
//
// Nothing here defines a sitting or correctness. The clock is the engine's collapseIdle,
// a placement is an entry of the engine's solveTrace, and a letter is correct when the
// engine's comparator says so. This file adds what the engine does not have: the zero on
// the first keystroke, the promise that the clock never steps back, and the words.
//
// INV-9 by the endgame-is-pure boundary rule: this package imports @crossy/engine and
// nothing else. No IO, clock, randomness or ambient identity; timestamps and user ids
// arrive as data. INV-6: the solution is an input and reaches the output only as the two
// booleans. Every `value` in the output is an input keystroke's value, something a member
// typed, and no field of the output type is read from the solution.

import { collapseIdle, matches, solveTrace } from "@crossy/engine";
import type { Direction, Solution, SolveEvent } from "@crossy/engine";

/** A clue's squares, as data: the clue list entry `{ number, direction, cells }`. */
export interface Word {
  readonly number: number;
  readonly direction: Direction;
  readonly cells: readonly number[];
}

/** How a row names a word. A device renders it as "17 Across". */
export interface ClueRef {
  readonly number: number;
  readonly direction: Direction;
}

/**
 * One keystroke. Its index in `PlayLog.events` is its identity; `seq` does not travel.
 * `value` is what was typed, or null for an erasure. `atSeconds` is the solve clock,
 * non-decreasing along the array. `first` marks the square's placement, and that event's
 * `userId` owns the square.
 */
export interface PlayLogEvent {
  readonly cell: number;
  readonly userId: string;
  readonly value: string | null;
  readonly atSeconds: number;
  readonly correct: boolean;
  readonly first: boolean;
}

/** The words one keystroke finished, across before down. `event` indexes `PlayLog.events`. */
export interface PlayLogRow {
  readonly event: number;
  readonly clues: ClueRef[];
}

/** The keystrokes response, exactly (ENDGAME.md section 7.1). */
export interface PlayLog {
  readonly durationSeconds: number;
  readonly events: PlayLogEvent[];
  readonly rows: PlayLogRow[];
}

/**
 * Project a game's keystrokes to its play log.
 *
 * `events` are the `cell_events` rows as data, `at` in epoch milliseconds; they are read
 * in ascending `seq` order whatever order they arrive in. `solution` is the engine's
 * `Solution`. `words` is the clue list; its order carries no meaning.
 */
export function playLog(
  events: readonly SolveEvent[],
  solution: Solution,
  words: readonly Word[],
): PlayLog {
  // The keystrokes in seq order with `at` on the active axis (D29). collapseIdle sorts,
  // so this is also the numbering: a keystroke's index here is its identity.
  const keystrokes = collapseIdle(events);
  const clock = solveClockMs(keystrokes);

  // The placements, by seq (unique within a game): each square's first whole answer, or its
  // first correct keystroke when nobody entered one.
  const placements = new Set(
    solveTrace(keystrokes, solution).map((entry) => entry.seq),
  );

  const through = wordsThrough(words);
  // Per square: whether its standing letter is correct. An erasure, a wrong letter and a
  // square never written all read as not correct.
  const standsCorrect = new Map<number, boolean>();
  const finished = new Set<Word>();

  const out: PlayLogEvent[] = [];
  const rows: PlayLogRow[] = [];

  for (const [index, keystroke] of keystrokes.entries()) {
    const expected = solution.get(keystroke.cell);
    const correct =
      keystroke.value !== null &&
      expected !== undefined &&
      matches(expected, keystroke.value);

    out.push({
      cell: keystroke.cell,
      userId: keystroke.userId,
      value: keystroke.value,
      atSeconds: clock[index]! / 1000,
      correct,
      first: placements.has(keystroke.seq),
    });

    standsCorrect.set(keystroke.cell, correct);
    // Only a correct keystroke can complete a word, and only a word through its square.
    if (!correct) continue;
    const clues: ClueRef[] = [];
    for (const word of through.get(keystroke.cell) ?? []) {
      // Finished once, at the first completion: a word restored later makes no row.
      if (finished.has(word)) continue;
      if (word.cells.every((cell) => standsCorrect.get(cell) === true)) {
        finished.add(word);
        clues.push({ number: word.number, direction: word.direction });
      }
    }
    if (clues.length > 0) rows.push({ event: index, clues });
  }

  return { durationSeconds: (clock.at(-1) ?? 0) / 1000, events: out, rows };
}

/**
 * The solve clock of each keystroke in milliseconds, given the keystrokes already on the active
 * axis (`collapseIdle`, which also puts them in `seq` order): zero on the first keystroke.
 *
 * The wire promises a clock that never steps back. A device lands keystrokes in array order as
 * its clock passes each time, so a time earlier than the one before it would land late or out of
 * order. Under clock skew a later seq can carry an earlier `at`; that keystroke takes the time of
 * the one before it (a running maximum, which also keeps a time before the first keystroke's at
 * 0). Equal times are allowed. This is the wire's rule and lives here: the engine's active axis
 * is untouched, since the analysis bundle reads it too and orders its own steps by (at, seq).
 * The last entry is the solve length. The reactions' projection reads the same clock.
 */
export function solveClockMs(keystrokes: readonly SolveEvent[]): number[] {
  const zero = keystrokes[0]?.at ?? 0;
  const clock: number[] = [];
  let latest = 0;
  for (const keystroke of keystrokes) {
    latest = Math.max(latest, keystroke.at - zero);
    clock.push(latest);
  }
  return clock;
}

/**
 * Each square's words, across before down (then by number, so the order never depends on
 * the order of the clue list). A row lists the words it finished in this order, and the
 * first is the square's word (ENDGAME.md section 4), which opening-finish.ts reads.
 */
export function wordsThrough(words: readonly Word[]): Map<number, Word[]> {
  const ordered = [...words].sort(
    (a, b) => rank(a.direction) - rank(b.direction) || a.number - b.number,
  );
  const through = new Map<number, Word[]>();
  for (const word of ordered) {
    for (const cell of new Set(word.cells)) {
      const list = through.get(cell);
      if (list === undefined) through.set(cell, [word]);
      else list.push(word);
    }
  }
  return through;
}

function rank(direction: Direction): number {
  return direction === "across" ? 0 : 1;
}
