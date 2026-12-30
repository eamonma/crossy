// How many lines a clue takes in a print column: 150 points of 12-point Newsreader, about what a
// 15 by 15 puzzle on one page gives. A platform that can measure the font hands in its measure.
const COLUMN = 150;
/** The mean width of a character in that font. */
const MEAN_WIDTH = 5.4;

/** The width of some text in that font, in points. */
export type WidthOf = (text: string) => number;
export type PrintedLines = (text: string) => number;

export function linesFor(
  text: string,
  widthOf: WidthOf,
  column = COLUMN,
): number {
  const space = widthOf(" ");
  let lines = 1;
  let used = 0;
  for (const word of text.trim().split(/\s+/)) {
    const width = widthOf(word);
    if (used > 0 && used + space + width > column) {
      lines += 1;
      used = width;
    } else used += (used > 0 ? space : 0) + width;
  }
  return lines;
}

/** Remembers what it measured: every edit asks about every clue in the puzzle. */
export function createPrintedLines(
  widthOf: WidthOf = (text) => text.length * MEAN_WIDTH,
): PrintedLines {
  const known = new Map<string, number>();
  return (text) => {
    const hit = known.get(text);
    if (hit !== undefined) return hit;
    const lines = linesFor(text, widthOf);
    if (known.size > 2000) known.clear();
    known.set(text, lines);
    return lines;
  };
}
