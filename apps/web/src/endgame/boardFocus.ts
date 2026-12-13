// The keyboard's focus square on the finished board. The arrows move it one white square at a time,
// over black squares, and it stops at the edge. Enter opens what the preview shows for it, which is
// what a click on it would open (Board.tsx, the engine's actionAt). Pure.

export interface FocusGrid {
  readonly cols: number;
  readonly rows: number;
  readonly blocks: ReadonlySet<number>;
}

const STEP: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

export function moveFocus(grid: FocusGrid, cell: number, key: string): number {
  const d = STEP[key];
  if (!d) return cell;
  let col = cell % grid.cols;
  let row = Math.floor(cell / grid.cols);
  for (;;) {
    col += d[0];
    row += d[1];
    if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) return cell;
    const next = row * grid.cols + col;
    if (!grid.blocks.has(next)) return next;
  }
}

/** Where the focus square starts: the solve cursor's square, else the first white one. */
export function focusStart(grid: FocusGrid, cursor: number | null): number {
  if (cursor !== null && cursor >= 0 && !grid.blocks.has(cursor)) return cursor;
  for (let i = 0; i < grid.cols * grid.rows; i++)
    if (!grid.blocks.has(i)) return i;
  return 0;
}
