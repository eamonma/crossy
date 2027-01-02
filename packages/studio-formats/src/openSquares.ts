// The squares of a file as the Studio has squares.
import { toFill } from "@crossy/protocol/studio";
import type { OpenSquare, Square } from "@crossy/protocol/studio";
import { fromAnswer } from "@crossy/puzzle-files";
import type {
  FileOpenSquare,
  FileSquare,
  PuzzleFile,
} from "@crossy/puzzle-files";
import { cut, FILL_PATTERN, lettersOf, LIMITS } from "@crossy/studio";
import { fromFileShade } from "./shades";

/** The answers in an open square, each side of a slash by itself: `HOT/COLD` is two. */
const waysOf = (square: FileSquare): string[] =>
  square.kind !== "open"
    ? []
    : square.answers.flatMap((answer) => {
        const ways = fromAnswer(answer)
          .split("/")
          .map((way) => way.trim())
          .filter((way) => way !== "");
        return ways.length > 1 ? ways : [fromAnswer(answer)];
      });
/** What the Studio puts in the square: the letters of the first. */
export const fillOf = (square: FileSquare): string =>
  lettersOf(waysOf(square)[0] ?? "");

/** Whether the square is anything but right with one answer of plain letters, which is all the Studio has. */
export type Written = "plain" | "ways" | "symbols";
export function howWritten(square: FileSquare): Written {
  const ways = waysOf(square);
  if (ways.length > 1) return "ways";
  return ways.some((way) => lettersOf(way).length < way.length)
    ? "symbols"
    : "plain";
}

function openSquare(square: FileOpenSquare): OpenSquare {
  const fill = fillOf(square);
  return {
    kind: "open",
    ...(FILL_PATTERN.test(fill) && {
      fill: toFill(fill),
      ...(square.given && { given: true }),
    }),
    ...(square.circle && { circle: true }),
    ...(square.shade !== undefined && {
      shade: cut(fromFileShade(square.shade), LIMITS.line),
    }),
  };
}

export function readSquares({ squares, cols }: PuzzleFile): Square[] {
  const isOpen = (i: number): boolean => squares[i]?.kind === "open";
  return squares.map((square, i): Square => {
    if (square.kind !== "open") return { kind: square.kind };
    // A bar has an open square on both sides.
    const right = i % cols < cols - 1 && isOpen(i + 1);
    const below = isOpen(i + cols);
    return {
      ...openSquare(square),
      ...(square.barRight && right && { barRight: true }),
      ...(square.barBelow && below && { barBelow: true }),
    };
  });
}
