// The part of a grid that stands, and which theme entries left it. Both are worked out, never stored
// (ARCHITECTURE.md, section 3.1).
import { fromFill } from "@crossy/protocol/studio";
import type { Letters, StudioDocument } from "@crossy/protocol/studio";
import { derive } from "./derive";
import type { PuzzleView } from "./derive";

/** A grid as the filler is asked about it: what stands is written, and every other square is free. */
export interface StandingGrid {
  /** One string a row: "." for a free square, "#" for a black square, else a letter. A square outside
   * the grid is a "#" too, told apart by being in `locked`. */
  readonly pattern: readonly string[];
  /** Squares of more than one letter, which `pattern` has the first of. */
  readonly rebus: readonly (readonly [number, string])[];
  /** Locked letters, and squares outside the grid. */
  readonly locked: readonly number[];
}

export interface StandingOptions {
  /** For a build: black squares that are suggestions are free, unless something holds them. Left out, as
   * for an autofill: every black square stands, since an autofill changes none. */
  readonly blocks?: boolean;
  /** Only suggestions in these squares are free. Left out: every suggestion is. */
  readonly among?: readonly number[];
}

export function standingGrid(
  document: StudioDocument,
  { blocks = false, among }: StandingOptions = {},
  view?: PuzzleView,
): StandingGrid {
  const { rows, cols, squares } = document.grid;
  const asked = among && new Set(among);
  const mayGo = (i: number): boolean => asked?.has(i) ?? true;
  const freeBlocks = blocks
    ? (view ?? derive(document)).slices.suggestedBlocks
    : new Set<number>();
  const rebus: [number, string][] = [];
  const locked: number[] = [];
  const drawn = squares.map((square, i) => {
    if (square.kind === "block")
      return freeBlocks.has(i) && mayGo(i) ? "." : "#";
    if (square.kind === "void" || square.locked) locked.push(i);
    if (square.kind === "void") return "#";
    if (square.fill === undefined || (square.suggested && mayGo(i))) return ".";
    const letters = fromFill(square.fill);
    if (letters.length > 1) rebus.push([i, letters]);
    return letters.charAt(0);
  });
  const pattern = Array.from({ length: rows }, (_, r) =>
    drawn.slice(r * cols, (r + 1) * cols).join(""),
  );
  return { pattern, rebus, locked };
}

/** Theme entries, and the revealer, that were in the grid before a change and are not after it, in the
 * order they had. */
export function leftTheGrid(before: PuzzleView, after: PuzzleView): Letters[] {
  const now = new Set(after.entries.map(({ letters }) => letters));
  const left = before.entries.flatMap(({ letters, themeEntry, revealer }) =>
    letters !== null && (themeEntry || revealer) && !now.has(letters)
      ? [letters]
      : [],
  );
  return [...new Set(left)];
}
