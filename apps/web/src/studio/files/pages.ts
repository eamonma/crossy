// A maker's puzzle as pages (print/): the puzzle as a solver is handed it, and the page of answers.
import { Copy } from "@crossy/copy/web";
import { toPrint } from "@crossy/studio-formats";
import type { PrintedEntry, PrintedPuzzle } from "@crossy/studio-formats";
import type { Puzzle } from "../../domain/types";
import type { Printable } from "../../print/PrintedPages";
import type { PuzzleView, StudioDocument } from "../contracts";

/** The puzzle as the page draws one, with what stands beside each number. */
function puzzleWith(
  { rows, cols, blocks, circles, shaded, across, down }: PrintedPuzzle,
  numbers: ReadonlyMap<number, number>,
  says: (entry: PrintedEntry) => Pick<PrintedEntry, "text" | "runs">,
): Puzzle {
  const clueOf = (entry: PrintedEntry) => ({
    number: entry.number,
    direction: entry.direction,
    cells: entry.cells,
    ...says(entry),
  });
  return {
    rows,
    cols,
    blocks,
    numbers,
    circles,
    shadedCircles: shaded,
    wrong: new Set(),
    acrossClues: across.map(clueOf),
    downClues: down.map(clueOf),
  };
}

export function pagesOf(
  document: StudioDocument,
  view: PuzzleView,
  untitled: string,
): { readonly puzzle: Printable; readonly answers: Printable } {
  const printed = toPrint(document, view);
  const { numbers } = view.slices.structure;
  const title = printed.title ?? untitled;
  const words = { title, copyright: printed.copyright, link: null };
  return {
    puzzle: {
      puzzle: puzzleWith(printed, numbers, ({ text, runs }) => ({
        text,
        ...(runs !== undefined && { runs }),
      })),
      words: { ...words, byline: printed.byline },
      letters: printed.given,
      bars: printed.bars,
    },
    answers: {
      puzzle: puzzleWith(printed, numbers, ({ answer }) => ({ text: answer })),
      words: { ...words, copyright: null, byline: Copy.print.page.answers },
      letters: printed.letters,
      bars: printed.bars,
      answers: true,
    },
  };
}
