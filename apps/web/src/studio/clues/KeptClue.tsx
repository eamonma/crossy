// What the Studio says about clues before a change to the grid replaces their answers. No change
// removes a clue (INV-S2): it waits with its answer and comes back when the answer does. The Fill
// panel and autofill's review show this line beside a word that would replace a clued one.
import { Copy } from "@crossy/copy/studio";
import { recordOf, shownClue } from "@crossy/clues";
import type { Answers, EntryView, Letters } from "@crossy/clues";

/** The answers with clues that these entries would lose, given what each would spell. */
export function keptAnswers(
  entries: readonly EntryView[],
  answers: Answers,
  after: ReadonlyMap<number, Letters | null>,
): Letters[] {
  const spelled = new Set(
    entries.map((entry, i) =>
      after.has(i) ? (after.get(i) ?? null) : entry.letters,
    ),
  );
  return [
    ...new Set(
      [...after.keys()].flatMap((i) => {
        const entry = entries[i];
        if (entry?.letters == null || spelled.has(entry.letters)) return [];
        return shownClue(recordOf(answers, entry)) === null
          ? []
          : [entry.letters];
      }),
    ),
  ];
}

/** "TOES has a clue. The clue is kept, and comes back if TOES does." Null when none has one. */
export function keptText(answers: readonly Letters[]): string | null {
  const text = Copy.studioClues.kept;
  if (answers.length === 0) return null;
  return answers.length === 1
    ? text.replaceOne({ answer: answers[0]! })
    : text.replaceMany({ count: answers.length });
}
