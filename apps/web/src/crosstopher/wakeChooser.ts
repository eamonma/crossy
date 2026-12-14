// The finish wake's decision: once per game, on a finish seen live, the black square beside the last
// square filled opens its eyes and looks at it. This file decides whether he wakes and which block;
// FinishWake.tsx (loaded only when he does) draws it. He never reacts to letters, checks or reveals:
// the only inputs are the live edge, the finishing square and the board's blocks.
import { gazeToward } from "./gaze";

export interface WakeBoard {
  readonly cols: number;
  readonly rows: number;
  readonly blocks: ReadonlySet<number>;
}

/**
 * The block beside `cell`: the nearest black square by distance between centres. Ties go to the
 * block in the cell's own row, then to the one on its left (so he looks across at the square, the
 * way the icon looks at the gold), then to the lower index. Null on a board with no block.
 */
export function wakeBlock(board: WakeBoard, cell: number): number | null {
  const r0 = Math.floor(cell / board.cols);
  const c0 = cell % board.cols;
  let best: number | null = null;
  let bestKey: [number, number, number, number] | null = null;
  for (const b of board.blocks) {
    const r = Math.floor(b / board.cols);
    const c = b % board.cols;
    const key: [number, number, number, number] = [
      Math.hypot(r - r0, c - c0),
      r === r0 ? 0 : 1,
      c < c0 ? 0 : 1,
      b,
    ];
    if (bestKey === null || less(key, bestKey)) {
      best = b;
      bestKey = key;
    }
  }
  return best;
}

function less(a: readonly number[], b: readonly number[]): boolean {
  for (let i = 0; i < a.length; i++) {
    if (Math.abs(a[i]! - b[i]!) > 1e-9) return a[i]! < b[i]!;
  }
  return false;
}

export interface WakeInput {
  /** The live completion edge (observeCompletion's bloom, INV-3): false for a room opened finished. */
  readonly bloom: boolean;
  /** The square whose cellSet finished the board, or null when the finish came by snapshot. */
  readonly finalCell: number | null;
  readonly reduce: boolean;
  readonly board: WakeBoard;
}

export interface Wake {
  readonly block: number;
  readonly cell: number;
  /** Where he looks: the finishing square, as a gaze vector. */
  readonly gaze: [number, number];
}

/** In cells: a square next door draws a clear sideways look, a diagonal one the full stop. */
const REACH_CELLS = 1.2;

export function finishWake(input: WakeInput): Wake | null {
  if (!input.bloom || input.reduce || input.finalCell === null) return null;
  const block = wakeBlock(input.board, input.finalCell);
  if (block === null) return null;
  const { cols } = input.board;
  const dx = (input.finalCell % cols) - (block % cols);
  const dy = Math.floor(input.finalCell / cols) - Math.floor(block / cols);
  return {
    block,
    cell: input.finalCell,
    gaze: gazeToward(dx, dy, REACH_CELLS),
  };
}
