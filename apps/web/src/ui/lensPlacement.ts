// Where the rebus entry stands (design/solve/REBUS.md R6), as data. It stands beside its square,
// off the word being solved: above an across word's square (below on the top row), beside a down
// word's square on the roomier side. So the word in hand is never covered, only a strip of its
// neighbours, and the entry is where the eyes already are. Percentages of the board, so it lands
// at any board scale, as the reaction HUD's do.
import type { Direction } from "@crossy/engine";

export type LensSide = "above" | "below" | "before" | "after";

export interface LensPlacement {
  readonly side: LensSide;
  /** Along the square's edge: centred, or flush with the square's own side at the board's edges so
   * the entry never hangs off the board. */
  readonly align: "start" | "center" | "end";
  /** The square's box, in percent of the board. */
  readonly square: {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
  };
}

export function lensPlacement({
  cols,
  rows,
  cell,
  direction,
}: {
  cols: number;
  rows: number;
  cell: number;
  direction: Direction;
}): LensPlacement {
  const row = Math.floor(cell / cols);
  const col = cell % cols;
  const square = {
    left: (col / cols) * 100,
    top: (row / rows) * 100,
    width: 100 / cols,
    height: 100 / rows,
  };
  if (direction === "across") {
    const third = cols / 3;
    const align =
      col < third ? "start" : col >= cols - third ? "end" : "center";
    return { side: row === 0 ? "below" : "above", align, square };
  }
  const third = rows / 3;
  const align = row < third ? "start" : row >= rows - third ? "end" : "center";
  return { side: col < cols / 2 ? "after" : "before", align, square };
}
