// Edges and rings: hairlines, bars, rails, an area's edge, circles and the frame. An edge crosses
// squares, so it is drawn for the whole grid at once.
import { memo, useMemo } from "react";
import type { Pattern } from "@crossy/engine";
import { useGrid } from "../GridHost";
import { ShadedCircle } from "../parts/ShadedCircle";
import { barsPath, outlinePath, railsPath, rulesPath } from "../paths";
import type { Run } from "../paths";
import { UNIT, xOf, yOf } from "../units";

/** The hairlines between squares. */
export const Rules = memo(function Rules({ pattern }: { pattern: Pattern }) {
  return (
    <path
      d={rulesPath(pattern, pattern.voids)}
      fill="none"
      stroke="var(--stroke)"
      strokeWidth={0.6}
    />
  );
});

/** The bars that end entries in a barred grid. */
export const Bars = memo(function Bars({ pattern }: { pattern: Pattern }) {
  const { bars } = pattern;
  if (bars === undefined || bars.size === 0) return null;
  return (
    <path
      d={barsPath(pattern, bars)}
      fill="none"
      stroke="var(--cell-block)"
      strokeWidth={3}
      strokeLinecap="square"
    />
  );
});

/** A line along each entry given. */
export const Rails = memo(function Rails({
  entries,
  paint,
}: {
  entries: readonly Run[];
  paint: string;
}) {
  const { shape } = useGrid();
  const d = useMemo(() => railsPath(shape, entries), [shape, entries]);
  if (d === "") return null;
  return (
    <path
      d={d}
      fill="none"
      stroke={paint}
      strokeWidth={1.4}
      strokeLinecap="round"
    />
  );
});

/** The edge of a set of squares taken together. */
export const Outline = memo(function Outline({
  squares,
  paint,
  width = 2,
}: {
  squares: Iterable<number> | null;
  paint: string;
  width?: number;
}) {
  const { shape } = useGrid();
  const d = useMemo(
    () => (squares === null ? "" : outlinePath(shape, squares)),
    [shape, squares],
  );
  if (d === "") return null;
  return (
    <path
      d={d}
      fill="none"
      stroke={paint}
      strokeWidth={width}
      strokeLinecap="square"
    />
  );
});

const NONE: ReadonlySet<number> = new Set();

/** Circled squares, and squares whose circle is shaded. Under the number and the letter. */
export const Circles = memo(function Circles({
  squares,
  shaded = NONE,
}: {
  squares: ReadonlySet<number>;
  shaded?: ReadonlySet<number>;
}) {
  const { shape } = useGrid();
  return (
    <>
      {[...shaded].map((square) => (
        <ShadedCircle
          key={`shaded-${square}`}
          cell={square}
          left={xOf(shape, square)}
          top={yOf(shape, square)}
        />
      ))}
      {[...squares].map((square) => (
        <circle
          key={square}
          cx={xOf(shape, square) + UNIT / 2}
          cy={yOf(shape, square) + UNIT / 2}
          r={UNIT / 2.1}
          fill="none"
          stroke="var(--circle)"
          strokeWidth={0.8}
        />
      ))}
    </>
  );
});

/** The rule that closes the board. Last, over the hairlines; it turns gold when the board has the
 * keyboard (styles.css .board-frame). */
export const Frame = memo(function Frame({ pattern }: { pattern: Pattern }) {
  const { cols, rows, voids } = pattern;
  const style = {
    fill: "none",
    stroke: "var(--board-frame)",
    strokeWidth: 2,
    pointerEvents: "none",
  } as const;
  if (voids === undefined || voids.size === 0)
    return (
      <rect
        className="board-frame"
        x={1}
        y={1}
        width={cols * UNIT - 2}
        height={rows * UNIT - 2}
        {...style}
      />
    );
  const squares = Array.from({ length: cols * rows }, (_, i) => i).filter(
    (square) => !voids.has(square),
  );
  return (
    <path
      className="board-frame"
      {...style}
      d={outlinePath(pattern, squares)}
    />
  );
});
