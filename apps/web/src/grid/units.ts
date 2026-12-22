// The web grid's one unit system (design/studio/GRID.md section 6). A square is 36 units on a side,
// a grid is cols * 36 by rows * 36, and every mark is placed in its square's own units: the contract
// the phones and the share card keep. Screen pixels appear in squareAt and scaleOf and nowhere else.
// Pure: no DOM, no React.

/** A square's side, in the grid's units. */
export const UNIT = 36;

/** How many squares across and down. Squares are numbered row by row from the top left. */
export interface Shape {
  readonly cols: number;
  readonly rows: number;
}

/** Where something is drawn on screen, as getBoundingClientRect gives it. */
export interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** Where a pointer landed: the square, and the point inside it in the square's own units. */
export interface Hit {
  readonly square: number;
  readonly col: number;
  readonly row: number;
  readonly u: number;
  readonly v: number;
}

type Cols = Pick<Shape, "cols">;

export const colOf = ({ cols }: Cols, square: number): number => square % cols;
export const rowOf = ({ cols }: Cols, square: number): number =>
  Math.floor(square / cols);
/** A square's left edge, in the grid's units. */
export const xOf = (shape: Cols, square: number): number =>
  colOf(shape, square) * UNIT;
/** A square's top edge, in the grid's units. */
export const yOf = (shape: Cols, square: number): number =>
  rowOf(shape, square) * UNIT;

/** The viewBox of an svg that draws the whole grid, or lies over one. */
export const viewBoxOf = ({ cols, rows }: Shape): string =>
  `0 0 ${cols * UNIT} ${rows * UNIT}`;

/** Screen pixels a unit: how large the grid is drawn. */
export const scaleOf = ({ cols }: Shape, box: Pick<Box, "width">): number =>
  box.width / (cols * UNIT);

/** The square under a screen point, or null outside the grid. A black square is a square: whether
 * it takes a tap is the board's choice, not the hit test's. */
export function squareAt(
  shape: Shape,
  box: Box,
  clientX: number,
  clientY: number,
): Hit | null {
  if (box.width <= 0 || box.height <= 0) return null;
  const across = ((clientX - box.left) / box.width) * shape.cols;
  const down = ((clientY - box.top) / box.height) * shape.rows;
  const col = Math.floor(across);
  const row = Math.floor(down);
  if (col < 0 || row < 0 || col >= shape.cols || row >= shape.rows) return null;
  return {
    square: row * shape.cols + col,
    col,
    row,
    u: (across - col) * UNIT,
    v: (down - row) * UNIT,
  };
}
