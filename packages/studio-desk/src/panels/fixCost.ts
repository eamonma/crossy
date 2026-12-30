// What a suggested fix takes from the puzzle, for the maker to weigh. The filler knows letters and
// nothing of what they are worth (contracts/fill.ts). Pure.
import { keptAnswers } from "../clues/kept";
import type { Fix, Letters, PuzzleView, StudioDocument } from "../contracts";

export interface FixCost {
  /** Letters it clears. */
  readonly letters: number;
  /** Theme entries that would no longer be in the grid. */
  readonly themeEntries: readonly Letters[];
  /** Answers whose clues are put by until the answer is back. */
  readonly clued: readonly Letters[];
}

export function fixCost(
  fix: Fix,
  { entries, slices }: PuzzleView,
  { answers }: Pick<StudioDocument, "answers">,
): FixCost {
  const changed = new Set(fix.squares);
  const cleared = [...changed].filter((square) => slices.letters.has(square));
  const gone = new Map<number, null>();
  entries.forEach(({ letters, squares }, i) => {
    if (letters !== null && squares.some((square) => changed.has(square)))
      gone.set(i, null);
  });
  const lost = [...gone.keys()].map((i) => entries[i]!);
  return {
    letters: cleared.length,
    themeEntries: lost
      .filter(({ themeEntry, revealer }) => themeEntry || revealer)
      .map(({ letters }) => letters!),
    clued: keptAnswers(entries, answers, gone),
  };
}
