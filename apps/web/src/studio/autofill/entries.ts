// Which entries autofill is about: the hardest one, and the squares round one. Pure.
import type {
  Command,
  EntryView,
  Place,
  PuzzleView,
  Survey,
} from "../contracts";

export const samePlace = (a: Place, b: Place): boolean =>
  a.dir === b.dir && a.row === b.row && a.col === b.col;

export const entryIn = (
  { entries }: Pick<PuzzleView, "entries">,
  place: Place,
): EntryView | undefined => entries.find((entry) => samePlace(entry, place));

/** The entry through a square in one direction, else the other way. */
export function entryAt(
  { entries }: Pick<PuzzleView, "entries">,
  square: number,
  direction: Place["dir"],
): EntryView | undefined {
  const through = entries.filter(({ squares }) => squares.includes(square));
  return through.find(({ dir }) => dir === direction) ?? through[0];
}

/**
 * How many words are left for each entry that is not filled, fewest first. Where the grid can't be
 * filled, an entry counts by its own letters, since there is nothing to carry through.
 */
export function wordsLeft(
  survey: Survey,
  view: Pick<PuzzleView, "entries">,
): { entry: EntryView; words: number }[] {
  const left = survey.entries.flatMap(({ place, wordsThatFit, remaining }) => {
    const entry = entryIn(view, place);
    if (entry === undefined || entry.letters !== null) return [];
    const stuck = survey.stuck !== null && samePlace(survey.stuck, place);
    return [{ entry, words: stuck ? 0 : (remaining ?? wordsThatFit) }];
  });
  return left.sort((a, b) => a.words - b.words);
}

/** The unfilled entry with the fewest words that fit. */
export const hardestEntry = (
  survey: Survey,
  view: Pick<PuzzleView, "entries">,
): EntryView | null => wordsLeft(survey, view)[0]?.entry ?? null;

/** An entry's squares and those of the entries that cross it. */
export const squaresAround = (
  { entries }: Pick<PuzzleView, "entries">,
  entry: EntryView,
): number[] => [
  ...new Set([
    ...entry.squares,
    ...entry.crossings.flatMap((i) => entries[i]!.squares),
  ]),
];

/** The letters of an entry that clearing it takes out: not locked ones, nor those a filled crossing
 * entry also uses. */
export function squaresToClear(
  { entries, slices }: Pick<PuzzleView, "entries" | "slices">,
  entry: EntryView,
): number[] {
  const kept = new Set([
    ...slices.loneLocks,
    ...slices.lockedEntries.flatMap(({ squares }) => squares),
    ...entry.crossings.flatMap((i) =>
      entries[i]!.letters === null ? [] : entries[i]!.squares,
    ),
  ]);
  return entry.squares.filter(
    (square) => slices.letters.has(square) && !kept.has(square),
  );
}

/** A word as one value a square: a rebus already in the entry takes as many letters as it holds. */
export function spellIn(
  { slices }: Pick<PuzzleView, "slices">,
  { squares }: Pick<EntryView, "squares">,
  word: string,
): string[] {
  let at = 0;
  return squares.map((square) => {
    const from = at;
    at += slices.letters.get(square)?.length ?? 1;
    return word.slice(from, at);
  });
}

export interface OtherWords {
  /** Squares to look at as empty, so other words can be found for a filled entry. */
  readonly without: readonly number[];
  /** What to run to put one in: the word, and out with the suggestions it no longer agrees with. */
  put(word: string): Command[];
}

/**
 * Other words for an entry that has one. Suggestions that cross it may give way, since nobody has
 * accepted them; the maker's own letters stay, and so does a word made of them.
 */
export function otherWords(
  view: Pick<PuzzleView, "entries" | "slices">,
  entry: EntryView,
): OtherWords {
  const { letters, suggested } = view.slices;
  const givesWay = entry.crossings
    .map((i) => view.entries[i]!)
    .filter((crossing) =>
      crossing.squares.some(
        (square) =>
          !entry.squares.includes(square) &&
          (!letters.has(square) || suggested.has(square)),
      ),
    );
  const theirs = givesWay.flatMap(({ squares }) =>
    squares.filter((square) => suggested.has(square)),
  );
  const loose = new Set(givesWay.flatMap(({ squares }) => squares));
  const locked = new Set([
    ...view.slices.loneLocks,
    ...view.slices.lockedEntries.flatMap(({ squares }) => squares),
  ]);
  const own = entry.squares.filter(
    (square) =>
      !locked.has(square) &&
      (loose.has(square) ||
        view.slices.structure.entryAt(
          square,
          entry.dir === "across" ? "down" : "across",
        ) === undefined),
  );
  return {
    without: [...new Set([...own, ...theirs])],
    put(word) {
      const values = spellIn(view, entry, word);
      const changed = new Set(
        entry.squares.filter((square, i) => letters.get(square) !== values[i]),
      );
      const out = givesWay
        .filter(({ squares }) => squares.some((square) => changed.has(square)))
        .flatMap(({ squares }) => squares)
        .filter(
          (square) => suggested.has(square) && !entry.squares.includes(square),
        );
      return [
        { type: "clear", squares: [...new Set(out)] },
        { type: "fill", squares: entry.squares, values },
      ];
    },
  };
}
