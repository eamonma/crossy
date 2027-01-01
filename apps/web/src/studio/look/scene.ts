// A dressed puzzle as it is drawn: its grid, its strip of boards, which is the one that publishing sends, and where
// each board stands along the clock. Worked out once for each look and grid.
import type { Strip } from "@crossy/protocol/boards";
import { Looks } from "@crossy/studio";
import type { Look } from "@crossy/protocol/studio";
import { fromFill } from "@crossy/protocol/studio";
import type { Past, Squares, Thing } from "../../art/drawn/board";
import { pastOf } from "../../art/ending/stripPlay";
import type { Puzzle } from "../../domain/types";
import type { PuzzleView, StudioDocument } from "../contracts";

type Grid = StudioDocument["grid"];

/** The grid alone. A look drawn on it changes none of it. */
export interface Board {
  readonly grid: Grid;
  readonly puzzle: Puzzle;
  readonly letters: ReadonlyMap<number, string>;
  /** Every open square has a letter. */
  readonly filled: boolean;
}
export function boardOf(
  { grid }: StudioDocument,
  { slices }: PuzzleView,
): Board {
  const { rows, cols, squares } = grid;
  const letters = new Map(
    squares.flatMap((square, i) =>
      square.kind === "open" && square.fill !== undefined
        ? [[i, fromFill(square.fill)] as const]
        : [],
    ),
  );
  const blocks = new Set(
    squares.flatMap(({ kind }, i) => (kind === "open" ? [] : i)),
  );
  return {
    grid,
    letters,
    filled: letters.size + blocks.size === squares.length,
    puzzle: {
      rows,
      cols,
      blocks,
      numbers: slices.structure.numbers,
      circles: slices.circled,
      shadedCircles: slices.shaded,
      wrong: new Set(),
      acrossClues: [],
      downClues: [],
    },
  };
}

/** Where the ending is at a moment: on its way to board `k`, or there. */
export interface Where {
  readonly k: number;
  /** How far on its way. 1 once it is there. */
  readonly p: number;
  /** How far through the time it stays. */
  readonly held: number;
}

export interface Scene {
  readonly board: Board;
  readonly look: Look;
  readonly strip: Strip;
  readonly things: readonly Thing[];
  readonly squares: Squares;
  /** How far anything is past the grid, on any board. */
  readonly past: Past;
  /** When each board is all there, how long it took, and how long it stays. */
  readonly starts: readonly number[];
  readonly times: readonly number[];
  readonly holds: readonly number[];
  readonly length: number;
}
export function sceneOf(look: Look, board: Board): Scene {
  const { grid, puzzle } = board;
  const strip = Looks.stripOf(look, grid);
  const times = strip.boards.map(({ ms = 0 }) => ms);
  const holds = strip.boards.map(({ hold = 0 }) => hold);
  const starts = times.map((_, k) =>
    times
      .slice(0, k + 1)
      .reduce((sum, ms, j) => sum + ms + (j < k ? holds[j]! : 0), 0),
  );
  return {
    board,
    look,
    strip,
    squares: puzzle,
    things: strip.things.flatMap(({ id, on, over, drawing }): Thing[] =>
      drawing === undefined ? [] : [{ id, on, over, drawing }],
    ),
    past: pastOf(strip, puzzle),
    starts,
    times,
    holds,
    length: starts.at(-1)! + holds.at(-1)!,
  };
}

export function whereAt(
  { starts, times, holds }: Pick<Scene, "starts" | "times" | "holds">,
  ms: number,
): Where {
  if (ms <= 0) return { k: 0, p: 1, held: 0 };
  const last = starts.length - 1;
  for (let k = 1; k <= last; k += 1) {
    const [start, long, hold] = [starts[k]!, times[k]!, holds[k]!];
    if (ms < start) return { k, p: 1 - (start - ms) / long, held: 0 };
    if (ms < start + hold || k === last)
      return {
        k,
        p: 1,
        held: hold === 0 ? 1 : Math.min(1, (ms - start) / hold),
      };
  }
  return { k: 0, p: 1, held: 0 };
}
