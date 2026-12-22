// What the list of puzzles shows of one, worked out when it is saved so the list never has to read
// whole documents.
import type { PuzzleSummary, StudioDocument } from "../contracts";

export function summarize(
  document: StudioDocument,
): Pick<
  PuzzleSummary,
  "title" | "rows" | "cols" | "blocks" | "filled" | "openSquares"
> {
  const { rows, cols, squares } = document.grid;
  const blocks: number[] = [];
  const filled: number[] = [];
  squares.forEach((square, i) => {
    if (square.kind !== "open") blocks.push(i);
    else if (square.fill !== undefined) filled.push(i);
  });
  return {
    title: document.meta.title.trim(),
    rows,
    cols,
    blocks,
    filled,
    openSquares: squares.length - blocks.length,
  };
}
