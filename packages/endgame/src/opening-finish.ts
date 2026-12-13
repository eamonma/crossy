// The opening and the finish (design/post-game/ENDGAME.md sections 5.2, 5.4 and 8; the
// vectors/endgame/opening-finish.json family). The two picks that fill in every completed
// game: the first letter, right or wrong, and the last keystroke. They are facts of the play
// log. Nothing here is tuned, measured against a baseline or chosen between candidates, which
// is why they shipped ahead of the rest as picker version 0.
//
// Until version 2 the opening was the first placement, with the first word finished as a
// second sentence. The owner ruled on 2026-12-13, after the pacing lab, that the opening is the
// game's first keystroke, right or wrong, lighting its square, and that the first-word sentence
// goes (ENDGAME.md section 2, ruling 25). A different moment is a new kind, `first-letter`;
// rooms version 1 chose keep their `first-square` (pick.ts).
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
import type { FirstLetterPick, LastSquarePick } from "./pick";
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
 * A completed game yields both. The function is total over any log: no letter (an empty log,
 * or erasures only) means no opening, a last keystroke that is not a correct letter means no
 * finish, and a pick whose square is in no word is not generated (section 5.2), since its
 * sentence places the square in a word.
 */
export function openingAndFinish(
  log: PlayLog,
  words: readonly Word[],
  numbers: Pick<PickerNumbers, "leadSeconds">,
): (FirstLetterPick | LastSquarePick)[] {
  const wordOf = squareWords(words);
  const leadMs = toMs(numbers.leadSeconds);
  const picks: (FirstLetterPick | LastSquarePick)[] = [];

  // The first letter is never after the last keystroke, so this is already time order,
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

/**
 * The opening: the first keystroke that writes a letter, right or wrong (section 5.2). An
 * erasure writes none, so an erasure of an empty square before any letter is the clock's zero
 * and not the opening. The typist is named whether or not the letter was right: the sentence
 * says who filled the first square and nothing about the letter (section 6.1).
 */
export function openingPick(
  log: PlayLog,
  wordOf: ReadonlyMap<number, ClueRef>,
): Unled<FirstLetterPick> | null {
  const letter = log.events.find((event) => event.value !== null);
  if (letter === undefined) return null;
  // Not generated for a square in no word, and it does not move on to a later letter.
  const clue = wordOf.get(letter.cell);
  if (clue === undefined) return null;
  return {
    slot: "opening",
    kind: "first-letter",
    atSeconds: letter.atSeconds,
    fromSeconds: letter.atSeconds,
    cells: [letter.cell],
    userId: letter.userId,
    clue,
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
