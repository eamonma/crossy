// A board's numbers and clues, from its grid alone. The numbering is the engine's (numberGrid,
// pinned by vectors/v1/numbering), the same structure ingestion produces on the server
// (DESIGN.md §7); this gives it the web's Clue shape.
import { numberGrid, type Entry } from "@crossy/engine";
import type { Clue } from "./types";

export interface Layout {
  numbers: ReadonlyMap<number, number>;
  acrossClues: Clue[];
  downClues: Clue[];
}

const toClue = ({ number, direction, squares }: Entry): Clue => ({
  number,
  direction,
  cells: squares,
});

export function computeLayout(
  cols: number,
  rows: number,
  blocks: ReadonlySet<number>,
): Layout {
  const { numbers, across, down } = numberGrid({ cols, rows, blocks });
  return {
    numbers,
    acrossClues: across.map(toClue),
    downClues: down.map(toClue),
  };
}
