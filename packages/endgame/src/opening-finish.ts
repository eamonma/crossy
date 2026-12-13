// The opening and the finish (design/post-game/ENDGAME.md sections 5.2, 5.4 and 8; the
// vectors/endgame/opening-finish.json family). The two picks that fill in every completed
// game: the first placement, and the last keystroke. They are facts of the play log. Nothing
// here is tuned, measured against a baseline or chosen between candidates, which is why they
// ship ahead of the rest as picker version 0.
//
// This is not `pickMoments` (pick-moments.ts), which adds the six other slots, their
// candidates, standing clear and the cap. It calls `openingPick` and `finishPick` for these two
// slots, and runs the lead-in over its final list instead of over these two alone: the clamp of
// section 5.4 is "no earlier than the previous pick", and a middle pick between the two becomes
// the finish's previous pick.
//
// INV-9 by the endgame-is-pure boundary rule. INV-6: the play log holds every typed letter,
// and no pick has a field that could take one (pick.ts).

import { toMs } from "./clock";
import type { FirstSquarePick, LastSquarePick } from "./pick";
import type { PickerNumbers } from "./numbers";
import { wordsThrough } from "./play-log";
import type { ClueRef, PlayLog, Word } from "./play-log";

/** A pick before its lead-in is known. The lead-in depends on the picks around it. */
export type Unled<P> = Omit<P, "playFromSeconds">;

/**
 * The opening and the finish of a play log, in order, each with its lead-in.
 *
 * `log` is `playLog`'s result. `words` is the clue list it was computed with. `numbers` is
 * the picker's table, passed in: this reads `leadSeconds` and nothing else.
 *
 * A completed game yields both. The function is total over any log: no placement means no
 * opening, a last keystroke that is not a correct letter means no finish, and a pick whose
 * square is in no word is not generated (section 5.2), since its sentence places the square
 * in a word.
 */
export function openingAndFinish(
  log: PlayLog,
  words: readonly Word[],
  numbers: Pick<PickerNumbers, "leadSeconds">,
): (FirstSquarePick | LastSquarePick)[] {
  const wordOf = squareWords(words);
  const leadMs = toMs(numbers.leadSeconds);
  const picks: (FirstSquarePick | LastSquarePick)[] = [];

  // The first placement is never after the last keystroke, so this is already time order,
  // and the opening comes first on a tie, as slot order asks (section 5.3).
  const opening = openingPick(log, wordOf);
  if (opening !== null) {
    picks.push({
      ...opening,
      playFromSeconds: playFrom(opening.atSeconds, 0, leadMs),
    });
  }
  const finish = finishPick(log, wordOf);
  if (finish !== null) {
    picks.push({
      ...finish,
      playFromSeconds: playFrom(
        finish.atSeconds,
        opening?.atSeconds ?? 0,
        leadMs,
      ),
    });
  }
  return picks;
}

/** The opening: the first placement, and the first word row, which names nobody. */
export function openingPick(
  log: PlayLog,
  wordOf: ReadonlyMap<number, ClueRef>,
): Unled<FirstSquarePick> | null {
  const placement = log.events.find((event) => event.first);
  if (placement === undefined) return null;
  const clue = wordOf.get(placement.cell);
  if (clue === undefined) return null;

  // "The first word" is the first word row by definition (section 4): a word is finished at
  // its first completion, and rows ascend by keystroke. A row's clues are across before
  // down, so a first row of two words names the across one.
  const row = log.rows[0];
  const finishedBy = row === undefined ? undefined : log.events[row.event];
  const first = row?.clues[0];
  return {
    slot: "opening",
    kind: "first-square",
    atSeconds: placement.atSeconds,
    fromSeconds: placement.atSeconds,
    cells: [placement.cell],
    userId: placement.userId,
    clue,
    firstWord:
      first === undefined || finishedBy === undefined
        ? null
        : { clue: first, atSeconds: finishedBy.atSeconds },
  };
}

/** The finish: the last keystroke, with the words it finished for the first time. */
export function finishPick(
  log: PlayLog,
  wordOf: ReadonlyMap<number, ClueRef>,
): Unled<LastSquarePick> | null {
  const index = log.events.length - 1;
  const last = log.events[index];
  // In a completed game the last keystroke completed the board, so it is a correct letter.
  // One that is not placed no last square.
  if (last === undefined || !last.correct) return null;
  const clue = wordOf.get(last.cell);
  if (clue === undefined) return null;

  // Its row, if it has one. A keystroke that restored a square whose words were finished
  // earlier has none: a word is not finished twice.
  const row = log.rows.find((r) => r.event === index);
  return {
    slot: "finish",
    kind: "last-square",
    atSeconds: last.atSeconds,
    fromSeconds: last.atSeconds,
    cells: [last.cell],
    userId: last.userId,
    clue,
    finished: row === undefined ? [] : [...row.clues],
  };
}

/**
 * Where an instant pick's lead-in starts (section 5.4): `leadMs` before it, then no earlier
 * than the pick before it landed, no earlier than 0, and no later than the pick itself.
 * Seconds in and out, whole milliseconds between (clock.ts).
 */
function playFrom(
  atSeconds: number,
  previousAtSeconds: number,
  leadMs: number,
): number {
  const at = toMs(atSeconds);
  const earliest = Math.max(toMs(previousAtSeconds), 0);
  return Math.min(at, Math.max(at - leadMs, earliest)) / 1000;
}

/** A square's word (section 4): its across word, or its down word if no across word crosses it. */
export function squareWords(words: readonly Word[]): Map<number, ClueRef> {
  const wordOf = new Map<number, ClueRef>();
  // `wordsThrough` lists each square's words across before down, so the first is the one.
  for (const [cell, through] of wordsThrough(words)) {
    const word = through[0];
    if (word !== undefined) {
      wordOf.set(cell, { number: word.number, direction: word.direction });
    }
  }
  return wordOf;
}
