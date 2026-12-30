// The Studio's black squares: whole for the maker's, and for a suggestion a smaller gray one, loose in
// its square like a tile nobody has pressed home. Size says it as well as shade, since at night a gray
// square between slate and black could be either. When one becomes the maker's it grows into its square,
// and when it stops being theirs it comes loose, from wherever it had got to.
import { memo } from "react";
import type { Pattern } from "@crossy/engine";
import { useGrid } from "../../grid/GridHost";
import { UNIT, xOf, yOf } from "../../grid/units";

/** How much of its square a loose one takes, side by side. */
export const LOOSE = 13 / 18;
const MOVE = "240ms var(--ease-standard)";

const BlackSquare = memo(function BlackSquare({
  x,
  y,
  loose,
  still,
}: {
  x: number;
  y: number;
  loose: boolean;
  still: boolean;
}) {
  return (
    <rect
      x={x}
      y={y}
      width={UNIT}
      height={UNIT}
      data-loose={loose || undefined}
      style={{
        fill: loose ? "var(--block-suggested)" : "var(--cell-block)",
        transform: `scale(${loose ? LOOSE : 1})`,
        transformBox: "fill-box",
        transformOrigin: "center",
        transition: still ? "none" : `transform ${MOVE}, fill ${MOVE}`,
      }}
    />
  );
});

/** A node a square, so that each moves by itself: a grid has a few dozen, and typing redraws none. */
export const BlackSquares = memo(function BlackSquares({
  pattern,
  suggested,
  still,
}: {
  pattern: Pattern;
  suggested: ReadonlySet<number>;
  /** Less motion was asked for. */
  still: boolean;
}) {
  const { shape } = useGrid();
  return [...pattern.blocks].map((square) => (
    <BlackSquare
      key={square}
      x={xOf(shape, square)}
      y={yOf(shape, square)}
      loose={suggested.has(square)}
      still={still}
    />
  ));
});
