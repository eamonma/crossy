// The numbers the Statistics panel shows beyond the plain counts. Pure.
import type { EntryView, PuzzleView } from "../contracts";

export interface Statistics {
  /** To one decimal place, or null with no entries. */
  averageLength: number | null;
  /** From the shortest entry to the longest, with the lengths nobody has between them. */
  lengths: readonly { length: number; count: number }[];
  letters: readonly { letter: string; count: number }[];
  unused: readonly string[];
}

const ALPHABET = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];

export function statisticsOf({
  entries,
  slices,
}: Pick<PuzzleView, "entries" | "slices">): Statistics {
  const byLength = new Map<number, number>();
  for (const { squares } of entries)
    byLength.set(squares.length, (byLength.get(squares.length) ?? 0) + 1);
  const known = [...byLength.keys()];
  const [least, most] = [Math.min(...known), Math.max(...known)];
  const total = entries.reduce((n, { squares }) => n + squares.length, 0);

  const byLetter = new Map(ALPHABET.map((letter) => [letter, 0]));
  for (const value of slices.letters.values())
    for (const letter of value)
      if (byLetter.has(letter)) byLetter.set(letter, byLetter.get(letter)! + 1);
  const letters = ALPHABET.map((letter) => ({
    letter,
    count: byLetter.get(letter)!,
  }));
  return {
    averageLength:
      entries.length === 0
        ? null
        : Math.round((10 * total) / entries.length) / 10,
    lengths:
      known.length === 0
        ? []
        : Array.from({ length: most - least + 1 }, (_, i) => ({
            length: least + i,
            count: byLength.get(least + i) ?? 0,
          })),
    letters,
    unused: letters.filter((l) => l.count === 0).map((l) => l.letter),
  };
}

export interface Scores {
  /** Of the filled entries in the word list, to a whole number. Null with none. */
  average: number | null;
  /** The lowest first, words the list does not have before them. */
  lowest: readonly { entry: EntryView; score: number | null }[];
}
/** Entries listed as the lowest scored. */
const LOWEST = 6;

/** What filled entries score. Theme entries are the maker's own and are not judged. */
export function scoresOf(
  entries: readonly EntryView[],
  scores: ReadonlyMap<string, number | null>,
): Scores {
  const known = entries.flatMap((entry) => {
    if (entry.letters === null || entry.themeEntry || entry.revealer) return [];
    const score = scores.get(entry.letters);
    return score === undefined ? [] : [{ entry, score }];
  });
  const listed = known.flatMap(({ score }) => score ?? []);
  return {
    average:
      listed.length === 0
        ? null
        : Math.round(listed.reduce((a, b) => a + b, 0) / listed.length),
    lowest: known
      .sort((a, b) => (a.score ?? -1) - (b.score ?? -1))
      .slice(0, LOWEST),
  };
}
