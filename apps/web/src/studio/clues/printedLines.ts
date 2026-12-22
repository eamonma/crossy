// How many lines a clue takes in a print column: 150 points of 12-point Newsreader, about what a
// 15 by 15 puzzle on one page gives. Measured with a canvas where there is one, else estimated.
const COLUMN = 150;
const FONT = '400 12px "Newsreader", Georgia, serif';
/** The mean width of a character in that font, for a browser with no canvas. */
const MEAN_WIDTH = 5.4;

export function linesFor(
  text: string,
  widthOf: (text: string) => number,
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
export function createPrintedLines(): (text: string) => number {
  const known = new Map<string, number>();
  let context: CanvasRenderingContext2D | null | undefined;
  return (text) => {
    const hit = known.get(text);
    if (hit !== undefined) return hit;
    context ??= globalThis.document?.createElement("canvas").getContext("2d");
    const canvas = context ?? null;
    if (canvas !== null) canvas.font = FONT;
    const lines = linesFor(text, (part) =>
      canvas === null
        ? part.length * MEAN_WIDTH
        : canvas.measureText(part).width,
    );
    if (known.size > 2000) known.clear();
    known.set(text, lines);
    return lines;
  };
}
