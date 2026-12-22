// Squares to and from the clipboard, as plain text. A single line of squares is its word, so it can
// be pasted into a message; an area is a line a row. "?" is a blank and "#" a black square, as word
// searches and puzzle files write them. When a square holds a rebus the squares are split by tabs,
// as a spreadsheet's are.
import type { Direction } from "@crossy/engine";
import { colOf, rowOf } from "../../grid/units";
import type { GridSlices } from "../contracts";

export function copied(
  { pattern, letters, shape }: GridSlices,
  squares: readonly number[],
): string {
  const values = squares.map((square) =>
    pattern.blocks.has(square) ? "#" : (letters.get(square) ?? "?"),
  );
  const between = values.some((value) => value.length > 1) ? "\t" : "";
  const cols = new Set(squares.map((square) => colOf(shape, square)));
  if (cols.size === 1) return values.join(between);
  const rows = new Map<number, string[]>();
  squares.forEach((square, i) => {
    const row = rowOf(shape, square);
    rows.set(row, [...(rows.get(row) ?? []), values[i]!]);
  });
  return [...rows.values()].map((row) => row.join(between)).join("\n");
}

export interface PasteTarget {
  readonly slices: GridSlices;
  /** Where the first letter goes. */
  readonly cursor: number;
  readonly direction: Direction;
}

/** The letters a paste puts in, or null when there are none. One line runs along the cursor's entry
 * to its end; several go in as a block, as far as the grid's edge. */
export function pasted(
  text: string,
  { slices, cursor, direction }: PasteTarget,
): { squares: number[]; values: string[] } | null {
  const { shape, structure } = slices;
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== "");
  const placed: [square: number, value: string][] = [];
  const [only] = lines;
  if (lines.length === 1 && only !== undefined) {
    const entry = structure.entryAt(cursor, direction)?.squares ?? [cursor];
    const from = entry.indexOf(cursor);
    // In one line a space or a hyphen is the word's own: ICE CREAM is ICECREAM in a grid.
    valuesOf(only.replace(/[^A-Za-z0-9?\t]/g, "")).forEach((value, i) => {
      const square = entry[from + i];
      if (square !== undefined) placed.push([square, value]);
    });
  } else
    lines.forEach((line, down) =>
      valuesOf(line).forEach((value, across) => {
        const col = colOf(shape, cursor) + across;
        const row = rowOf(shape, cursor) + down;
        if (col < shape.cols && row < shape.rows)
          placed.push([row * shape.cols + col, value]);
      }),
    );
  const letters = placed.filter(([, value]) => value !== "");
  if (letters.length === 0) return null;
  return {
    squares: letters.map(([square]) => square),
    values: letters.map(([, value]) => value),
  };
}

/** A line's squares, each as its letters; "" for one that says nothing. */
const valuesOf = (line: string): string[] =>
  (line.includes("\t") ? line.split("\t") : [...line]).map((value) =>
    // ASCII only (INV-1).
    value
      .replace(/[^A-Za-z0-9]/g, "")
      .replace(/[a-z]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 32)),
  );
