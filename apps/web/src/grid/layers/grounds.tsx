// Grounds: washes over squares. One shows a square, and the order a board lists them in is the
// precedence, so a black square goes after every wash. Each is one node or one a paint, whatever the
// grid's size, and renders again only when the slice it takes is replaced.
import { memo, useMemo } from "react";
import type { Direction } from "@crossy/engine";
import { useGrid } from "../GridHost";
import { runRect, squaresPath } from "../paths";
import type { Pattern, Structure } from "../structure";
import { UNIT, xOf, yOf } from "../units";

/** The ground of every square. A void is not part of the grid and stays bare. */
export const Paper = memo(function Paper({
  pattern,
  paint = "var(--cell-default)",
}: {
  pattern: Pattern;
  paint?: string;
}) {
  const { cols, rows, voids } = pattern;
  if (voids === undefined || voids.size === 0)
    return <rect width={cols * UNIT} height={rows * UNIT} fill={paint} />;
  const squares = Array.from({ length: cols * rows }, (_, i) => i).filter(
    (square) => !voids.has(square),
  );
  return <path d={squaresPath(pattern, squares)} fill={paint} />;
});

export const Blocks = memo(function Blocks({
  pattern,
  paint = "var(--cell-block)",
}: {
  pattern: Pattern;
  paint?: string;
}) {
  return <Tint squares={pattern.blocks} paint={paint} />;
});

/** One paint over any set of squares. */
export const Tint = memo(function Tint({
  squares,
  paint,
}: {
  squares: Iterable<number> | null;
  paint: string;
}) {
  const { shape } = useGrid();
  const d = useMemo(
    () => (squares === null ? "" : squaresPath(shape, squares)),
    [shape, squares],
  );
  return d === "" ? null : <path d={d} fill={paint} />;
});

/** A paint a square: who wrote it, or whose cursor stands there. */
export const Wash = memo(function Wash({
  paints,
}: {
  paints: ReadonlyMap<number, string>;
}) {
  const byPaint = new Map<string, number[]>();
  for (const [square, paint] of paints) {
    const squares = byPaint.get(paint);
    if (squares === undefined) byPaint.set(paint, [square]);
    else squares.push(square);
  }
  return [...byPaint].map(([paint, squares]) => (
    <Tint key={paint} squares={squares} paint={paint} />
  ));
});

/** Where the cursor is, and which of its two entries it is on. */
export interface Cursor {
  readonly square: number;
  readonly direction: Direction;
}

/** The entry the cursor is on. */
export const EntryBand = memo(function EntryBand({
  structure,
  square,
  direction,
  paint,
}: Cursor & { structure: Structure; paint: string }) {
  const { shape } = useGrid();
  const squares = structure.entryAt(square, direction)?.squares;
  if (squares === undefined) return null;
  const rect = runRect(shape, squares[0]!, squares[squares.length - 1]!);
  return <rect {...rect} fill={paint} />;
});

export const CursorSquare = memo(function CursorSquare({
  square,
  paint,
}: {
  square: number;
  paint: string;
}) {
  const { shape } = useGrid();
  return (
    <rect
      x={xOf(shape, square)}
      y={yOf(shape, square)}
      width={UNIT}
      height={UNIT}
      fill={paint}
    />
  );
});
