// What Slop's mascot is doing, from what is true of the puzzle: he reads the words, hauls black squares
// about while patterns are tried, and writes beside the board once the pattern is settled, since from
// then on people pick a square and nothing may stand over the board.
import type { WaitScreen } from "@crossy/protocol";
import type { Pose } from "./poses";

export interface Act {
  /** Where he stands: on the stage with the words, over the board, or in the panel beside. */
  readonly on: "bill" | "board" | "panel";
  readonly pose: Pose;
  /** Over the board: his top left corner, as shares of the board. */
  readonly x?: number;
  readonly y?: number;
  readonly flip?: boolean;
}

/** Where he runs to, one after another, in fifteenths of the board. */
const SPOTS = [
  [1, 1],
  [9, 5],
  [4, 8],
  [10, 1.5],
  [0.5, 6],
  [6, 3],
  [9, 9],
  [2, 4],
] as const;
/** The next spot is this many on, so that he crosses the board. */
const STRIDE = 3;

/** How long he stands at each job in the panel. */
export const BOUT_MS = 9_000;

/** How large he is over a board, as a share of it. */
export const onBoardWidth = (size: number): number =>
  size === 9 ? 2.4 / 9 : 3.7 / 15;

const OVER: Partial<Record<WaitScreen["line"], Pose>> = {
  stopped: "flat",
  unfinished: "stuck",
  noCrossword: "stuck",
  // He turns his back on words he will not have.
  refused: "back",
};

export function actOf({
  screen,
  titled,
  size,
  tryNumber,
  settled,
  cheering,
  bout,
  long,
  still,
}: {
  readonly screen: Pick<WaitScreen, "stage" | "line">;
  readonly titled: boolean;
  readonly size: number;
  /** Which try is on the board, or null. */
  readonly tryNumber: number | null;
  /** The pattern on the board is the puzzle's. */
  readonly settled: boolean;
  /** For a moment after it settled. */
  readonly cheering: boolean;
  /** Counts the bouts of work since. */
  readonly bout: number;
  /** Longer than puzzles usually take. */
  readonly long: boolean;
  readonly still: boolean;
}): Act {
  const over = OVER[screen.line];
  const reading = screen.stage !== "tries" && screen.stage !== "pattern";
  if (over !== undefined) return { on: reading ? "bill" : "panel", pose: over };
  if (screen.line === "ready") return { on: "panel", pose: "bow" };
  if (reading)
    return {
      on: "bill",
      pose: titled
        ? "bow"
        : screen.stage === "words"
          ? "point"
          : screen.stage === "note"
            ? "note"
            : "stand",
    };
  if (!settled) {
    if (still) return { on: "panel", pose: "carry" };
    const n = tryNumber ?? 0;
    const [x, y] = SPOTS[(n * STRIDE) % SPOTS.length]!;
    return {
      on: "board",
      pose: "carry",
      x: x / 15,
      y: y / 15,
      flip: n % 2 === 1,
    };
  }
  if (cheering && !still) {
    const [x, y] = size === 9 ? [6.3 / 9, 2.6 / 9] : [11 / 15, 5 / 15];
    return { on: "board", pose: "bow", x, y };
  }
  return { on: "panel", pose: long || bout % 3 === 1 ? "flat" : "write" };
}
