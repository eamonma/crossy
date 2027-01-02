// A maker's puzzle as it is printed: what is on the page for whoever solves it, and the answers for whoever
// made it. Worked out from what a file says, so paper and files cannot differ.
import type { Dir, StudioDocument } from "@crossy/protocol/studio";
import { fromAnswer, parseClueRuns } from "@crossy/puzzle-files";
import type { ClueRun, FileEntry, FileSquare } from "@crossy/puzzle-files";
import type { PuzzleView } from "@crossy/studio";
import { toFile } from "./toFile";

export interface PrintedEntry {
  readonly number: number;
  readonly direction: Dir;
  readonly cells: readonly number[];
  readonly text: string;
  readonly runs?: readonly ClueRun[];
  /** With the spaces people write in it, where the maker has: "ICE CREAM". */
  readonly answer: string;
}
export interface PrintedPuzzle {
  readonly title: string | null;
  readonly byline: string | null;
  readonly copyright: string | null;
  readonly rows: number;
  readonly cols: number;
  /** What is not open. A page has no other way to show a square that is not in the grid. */
  readonly blocks: ReadonlySet<number>;
  readonly circles: ReadonlySet<number>;
  readonly shaded: ReadonlySet<number>;
  /** A bar on a square's right edge (1), its bottom edge (2), or both (3). */
  readonly bars: ReadonlyMap<number, 1 | 2 | 3>;
  /** Every letter there is, by square, and those a solver is given. */
  readonly letters: ReadonlyMap<number, string>;
  readonly given: ReadonlyMap<number, string>;
  readonly across: readonly PrintedEntry[];
  readonly down: readonly PrintedEntry[];
}

const lettersIn = (square: FileSquare | undefined): string =>
  square?.kind === "open" && square.answers[0] !== undefined
    ? fromAnswer(square.answers[0])
    : "";

export function toPrint(
  document: StudioDocument,
  view: PuzzleView,
): PrintedPuzzle {
  const file = toFile(document, view);
  const { squares } = file;
  const which = (test: (square: FileSquare) => boolean): number[] =>
    squares.flatMap((square, i) => (test(square) ? [i] : []));
  const lettersAt = (cells: readonly number[]): ReadonlyMap<number, string> =>
    new Map(
      cells
        .map((i) => [i, lettersIn(squares[i])] as const)
        .filter(([, letters]) => letters !== ""),
    );
  const entry =
    (direction: Dir) =>
    (one: FileEntry): PrintedEntry => ({
      number: one.number,
      direction,
      cells: one.squares,
      ...parseClueRuns(
        file.showsEnumerations && one.enumeration !== undefined
          ? `${one.clue} (${one.enumeration})`
          : one.clue,
      ),
      answer:
        one.answer === undefined
          ? one.squares.map((i) => lettersIn(squares[i]) || "?").join("")
          : fromAnswer(one.answer).toUpperCase(),
    });
  return {
    title: file.title,
    byline: file.author,
    copyright: file.copyright,
    rows: file.rows,
    cols: file.cols,
    blocks: new Set(which(({ kind }) => kind !== "open")),
    circles: new Set(which((one) => one.kind === "open" && !!one.circle)),
    shaded: new Set(
      which((one) => one.kind === "open" && one.shade !== undefined),
    ),
    bars: view.slices.pattern.bars ?? new Map(),
    letters: lettersAt(squares.map((_, i) => i)),
    given: lettersAt(which((one) => one.kind === "open" && !!one.given)),
    across: file.across.map(entry("across")),
    down: file.down.map(entry("down")),
  };
}
