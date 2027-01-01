// A path's words: `M`, `L`, `Q`, `C` and `Z`, absolute, each written out.

/** One letter and its numbers. */
export type Word = readonly [letter: string, ...numbers: number[]];

const COUNT: Readonly<Record<string, number>> = {
  M: 2,
  L: 2,
  Q: 4,
  C: 6,
  Z: 0,
};
const FARTHEST = 100_000;
const NUMBER = /^-?\d+(\.\d+)?$/;

/** Null where anything in it is not understood. */
export function wordsOf(path: string): readonly Word[] | null {
  const words: Word[] = [];
  for (const [said = ""] of path.trim().matchAll(/[A-Za-z]?[^A-Za-z]*/g)) {
    if (said === "") continue;
    const letter = said[0]!;
    const rest = said
      .slice(1)
      .split(/[\s,]+/)
      .filter((one) => one !== "");
    const numbers = rest.map(Number);
    if (
      COUNT[letter] !== rest.length ||
      !rest.every((one) => NUMBER.test(one)) ||
      numbers.some((v) => Math.abs(v) > FARTHEST)
    )
      return null;
    words.push([letter, ...numbers]);
  }
  return words.length > 0 && words[0]![0] === "M" ? words : null;
}

/** In tenths of a unit: a thousandth of a square, a fifth of a pixel at the closest zoom there is. */
export const tenth = (value: number): number =>
  Math.round(value * 10) / 10 || 0;
export const pathOf = (words: readonly Word[]): string =>
  words
    .map(([letter, ...numbers]) => letter + numbers.map(tenth).join(" "))
    .join(" ");

/** Every point a path names. What it draws is never outside them. */
export const pointsOf = (
  words: readonly Word[],
): readonly (readonly [number, number])[] =>
  words.flatMap(([, ...v]) =>
    Array.from(
      { length: v.length / 2 },
      (_, i) => [v[2 * i]!, v[2 * i + 1]!] as const,
    ),
  );
