// The grid a screen reader reads, round a picture nobody can (design/studio/GRID.md section 11). It
// wraps the board's svg, holds the keyboard as its one tab stop, and lays an empty square over each
// drawn one, named in words, so a screen reader's own cursor lands where the square is. The cursor's
// square is aria-activedescendant: focus itself never leaves this element.
//
// Colour, corners and rails say nothing here, so the board's words must say everything they do.
import { memo, useId } from "react";
import type { ComponentProps, ReactNode } from "react";
import type { Shape } from "./units";

export interface AccessGridProps extends Omit<
  ComponentProps<"div">,
  "role" | "tabIndex" | "aria-label" | "aria-activedescendant"
> {
  shape: Shape;
  /** The grid's name in words. */
  label: string;
  /** Every square's name in words, row by row: "14, A, suggested". */
  names: readonly string[];
  /** The cursor's square. */
  active: number;
  /** The squares of a selected area. Omitted where a board selects nothing. */
  selected?: ReadonlySet<number>;
  /** The board: a GridHost with no label of its own. */
  children: ReactNode;
}

export function AccessGrid({
  shape,
  label,
  names,
  active,
  selected,
  className = "",
  children,
  ...rest
}: AccessGridProps) {
  const id = useId();
  return (
    <div
      {...rest}
      className={`board-wrap relative ${className}`}
      role="grid"
      tabIndex={0}
      aria-label={label}
      aria-activedescendant={`${id}${active}`}
      aria-multiselectable={selected === undefined ? undefined : true}
    >
      {children}
      <div
        role="rowgroup"
        className="pointer-events-none absolute inset-0 flex flex-col"
      >
        {Array.from({ length: shape.rows }, (_, row) => {
          const first = row * shape.cols;
          const squares = Array.from(
            { length: shape.cols },
            (_, i) => first + i,
          );
          return (
            <Row
              key={row}
              id={id}
              first={first}
              names={squares.map((square) => names[square] ?? "").join(BETWEEN)}
              selected={
                selected === undefined
                  ? null
                  : squares.map((s) => (selected.has(s) ? "1" : "0")).join("")
              }
            />
          );
        })}
      </div>
    </div>
  );
}

/** Between names in a row's one string. No word holds it. */
const BETWEEN = "\n";

/** One row. Its props are plain strings, so it renders again only when a name in it changes. */
const Row = memo(function Row({
  id,
  first,
  names,
  selected,
}: {
  id: string;
  first: number;
  names: string;
  selected: string | null;
}) {
  return (
    <div role="row" className="flex min-h-0 flex-1">
      {names.split(BETWEEN).map((name, i) => (
        <div
          key={i}
          id={`${id}${first + i}`}
          role="gridcell"
          className="min-w-0 flex-1"
          aria-label={name}
          aria-selected={selected === null ? undefined : selected[i] === "1"}
        />
      ))}
    </div>
  );
});
