// The rules of a puzzle that was made somewhere else. A file says none, so they are read off the grid: a puzzle
// should open with no warning about a rule that its maker never set.
import type { Preset, Symmetry } from "@crossy/protocol/studio";
import type { PuzzleFile } from "@crossy/puzzle-files";
import { partnersOf } from "@crossy/studio";

/** The most particular first: a grid that turns by a quarter also turns by a half. */
const SYMMETRIES: readonly Symmetry[] = [
  "quarterTurn",
  "rotational",
  "leftRight",
  "upDown",
  "diagonal",
  "antiDiagonal",
];
const SMALL_SIDE = 7;

export function symmetryOf(file: PuzzleFile): Symmetry {
  const { rows, cols, squares } = file;
  const isBlack = (i: number): boolean => squares[i]!.kind === "block";
  const black = squares.flatMap((_, i) => (isBlack(i) ? [i] : []));
  if (black.length === 0) return "rotational";
  return (
    SYMMETRIES.find(
      (symmetry) =>
        // What a symmetry needs a square grid for, no other grid has.
        (rows === cols || !/quarter|diagonal/i.test(symmetry)) &&
        black.every((i) => partnersOf(file, symmetry, i).every(isBlack)),
    ) ?? "none"
  );
}

/** Where about half the squares are in one entry only, the grid is of the British kind. */
export function presetOf(file: PuzzleFile): Preset {
  const { rows, cols, squares } = file;
  if (
    squares.some((one) => one.kind === "open" && (one.barRight || one.barBelow))
  )
    return "britishBarred";
  const entries = [...file.across, ...file.down];
  const times = new Map<number, number>();
  for (const i of entries.flatMap((one) => one.squares))
    times.set(i, (times.get(i) ?? 0) + 1);
  const once = [...times.values()].filter((count) => count === 1).length;
  if (once > times.size / 4) return "britishBlocked";
  return Math.max(rows, cols) <= SMALL_SIDE ? "mini" : "american";
}
