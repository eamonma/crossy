// The grid in words, for a screen reader (design/studio/GRID.md section 11). Everything the board
// draws in colour or in a corner is said here, a mark that lost its corner included.
import type { EntryView, GridSlices } from "../contracts";
import { lockedSquares } from "./locks";
import type { BoardMarks } from "../contracts";
import { Copy } from "@crossy/copy/studio";
import { nameOf } from "../names";

const words = Copy.studioGrid;

/** "HEART" as "H E A R T": a rebus is not a word to pronounce. */
const spelled = (letters: string) => [...letters].join(" ");

/** Every square's name, row by row: "14, A, suggested". */
export function squareNames(
  slices: GridSlices,
  marks: BoardMarks,
  trying: ReadonlyMap<number, string> | null,
): readonly string[] {
  const { shape, pattern, structure, letters } = slices;
  const locked = lockedSquares(slices);
  /** Each feature's words, in the order they matter. */
  const said = (square: number): (string | false | undefined)[] => {
    const value = letters.get(square);
    const tried = value === undefined ? trying?.get(square) : undefined;
    const count = marks.counts.get(square);
    const changed = marks.changed?.has(square) === true;
    return [
      structure.numbers.get(square)?.toString(),
      value === undefined ? words.square.blank : spelled(value),
      slices.suggested.has(square) && words.square.suggested,
      slices.given.has(square) && words.square.given,
      tried !== undefined && words.square.trying({ letter: spelled(tried) }),
      (marks.errors.has(square) || marks.wrong?.has(square)) &&
        words.square.error,
      marks.unfinished?.has(square) && words.square.unfinished,
      marks.warnings.has(square) && words.square.warning,
      count !== undefined && words.square.lettersFit({ count }),
      slices.notes.has(square) && words.square.note,
      locked.has(square) && words.square.locked,
      slices.themeSquares.has(square) && words.square.themeEntry,
      slices.circled.has(square) && words.square.circled,
      slices.shaded.has(square) && words.square.shaded,
      changed && words.square.changed,
    ];
  };
  return Array.from({ length: shape.cols * shape.rows }, (_, square) => {
    if (pattern.voids?.has(square) === true) return words.square.outside;
    if (pattern.blocks.has(square))
      return [
        words.square.blackSquare,
        slices.suggestedBlocks.has(square) && words.square.suggested,
        marks.changed?.has(square) && words.square.changed,
      ]
        .filter(Boolean)
        .join(", ");
    return said(square).filter(Boolean).join(", ");
  });
}

/** What entering an entry announces: its name, its length, its letters so far, then its clue. */
export function entryLine(entry: EntryView): string {
  const line = words.entry({
    label: nameOf(entry),
    length: entry.squares.length,
    pattern: spelled(entry.pattern),
  });
  const clue = entry.clue?.text ?? "";
  return clue === "" ? line : `${line}. ${clue}`;
}
