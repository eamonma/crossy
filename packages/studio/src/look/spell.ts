// Where a line can be read in a grid that is already filled: a square for each letter, no square twice, and in
// reading order as far as the letters allow, so that the light runs down the grid and not about it.
import { fromFill } from "@crossy/protocol/studio";
import type { StudioDocument } from "@crossy/protocol/studio";
import { lettersOf } from "../letters";

export interface Spelled {
  /** A square for each letter of the line, in its order. None where the grid cannot spell it. */
  readonly cells: readonly number[];
  /** Letters the grid has too few of, each once for every one that is wanting. */
  readonly missing: readonly string[];
}
/** Going back up the grid costs this many squares of distance. */
const BACK = 400;

/** Squares of one letter. One with more has no letter to light alone. */
const lettersIn = ({
  squares,
}: StudioDocument["grid"]): ReadonlyMap<number, string> =>
  new Map(
    squares.flatMap((square, i) => {
      const letters =
        square.kind === "open" && square.fill !== undefined
          ? fromFill(square.fill)
          : "";
      return letters.length === 1 ? [[i, letters] as const] : [];
    }),
  );

export function spell(line: string, grid: StudioDocument["grid"]): Spelled {
  const wanted = [...lettersOf(line)];
  const letters = lettersIn(grid);
  const places = new Map<string, number[]>();
  for (const [cell, letter] of letters)
    places.set(letter, [...(places.get(letter) ?? []), cell]);
  const left = new Map([...places].map(([c, cells]) => [c, cells.length]));
  const missing = wanted.filter((c) => {
    const n = left.get(c) ?? 0;
    left.set(c, n - 1);
    return n <= 0;
  });
  if (missing.length > 0 || wanted.length === 0) return { cells: [], missing };
  const stands = standing(wanted, letters, grid);
  if (stands !== null) return { cells: stands, missing };

  // The light goes down the grid as evenly as the letters allow, and starts again at the top only when it must.
  const stride = grid.squares.length / wanted.length;
  const used = new Set<number>();
  const cells: number[] = [];
  while (cells.length < wanted.length) {
    // Every letter has a square left, so a run is never empty.
    const run = longestRun(wanted.slice(cells.length), places, used, stride);
    run.forEach((cell) => used.add(cell));
    cells.push(...run);
  }
  return { cells, missing };
}

/** The line as it already stands in the grid, across or down. */
function standing(
  wanted: readonly string[],
  letters: ReadonlyMap<number, string>,
  { cols }: StudioDocument["grid"],
): readonly number[] | null {
  if (wanted.length < 2) return null;
  for (const by of [1, cols])
    for (const first of letters.keys()) {
      if (by === 1 && (first % cols) + wanted.length > cols) continue;
      const cells = wanted.map((_, i) => first + i * by);
      if (cells.every((cell, i) => letters.get(cell) === wanted[i]))
        return cells;
    }
  return null;
}

/** The most of these letters that can be read going forward only, spread as evenly as can be. */
function longestRun(
  wanted: readonly string[],
  places: ReadonlyMap<string, readonly number[]>,
  used: ReadonlySet<number>,
  stride: number,
): readonly number[] {
  let paths: { cells: number[]; cost: number }[] = [{ cells: [], cost: 0 }];
  for (const [i, letter] of wanted.entries()) {
    const next = (places.get(letter) ?? [])
      .filter((cell) => !used.has(cell))
      .flatMap((cell) => {
        const before = paths.filter(({ cells }) => (cells.at(-1) ?? -1) < cell);
        if (before.length === 0) return [];
        const best = before.reduce((a, b) => (b.cost < a.cost ? b : a));
        const far = Math.min(BACK, Math.abs(cell - (i + 0.5) * stride));
        return [{ cells: [...best.cells, cell], cost: best.cost + far }];
      });
    if (next.length === 0) break;
    paths = next;
  }
  return paths.reduce((a, b) => (b.cost < a.cost ? b : a)).cells;
}
