// The numbers the Statistics panel shows beyond the plain counts. Pure.
import type { PuzzleView } from "../contracts";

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
