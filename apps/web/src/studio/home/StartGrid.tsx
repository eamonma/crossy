// The grid of a puzzle being started: the word as it is typed, the square its next letter goes in, and
// black squares that slide to where the next pattern has them. It is drawn in the grid's own units and
// paint, so the puzzle's grid is this one. A picture only: the field beside it has the word.
import { useEffect, useMemo, useState } from "react";
import type { Mask } from "@crossy/protocol";
import { computeLayout } from "../../domain/layout";
import { PLACE } from "../../grid/corners";
import { SquareValue } from "../../grid/parts/SquareValue";
import { UNIT, viewBoxOf, xOf, yOf } from "../../grid/units";
import { moved } from "../../slop/patterns";
import { SIZES } from "./newPuzzle";
import type { NamedSize } from "./newPuzzle";
import { placed } from "./startGrids";

/** How long the typing stops before the black squares come in. */
const SETTLES_MS = 420;
/** What a black square waits for each square it is from the word, so they come in round it. */
const STEP_MS = 14;

export function StartGrid({
  size,
  letters,
  example,
}: {
  size: NamedSize;
  /** In capitals, and no more than the grid is wide. */
  letters: string;
  /** Nobody typed these. */
  example: boolean;
}) {
  const [settled, setSettled] = useState("");
  useEffect(() => {
    const wait = setTimeout(() => setSettled(letters), SETTLES_MS);
    return () => clearTimeout(wait);
  }, [letters]);
  const still = settled === letters;
  const side = SIZES[size];
  const { mask, at } = useMemo(
    () => placed(size, letters, still),
    [size, letters, still],
  );
  const key = mask.join("");
  // Each black square is the same one from pattern to pattern.
  const [drawn, setDrawn] = useState(() => ({
    key,
    blocks: moved([], mask as Mask),
  }));
  if (drawn.key !== key)
    setDrawn({
      key,
      blocks: moved(
        drawn.key.length === key.length ? drawn.blocks : [],
        mask as Mask,
      ),
    });
  const numbers = useMemo(() => {
    const blocks = [...key].flatMap((c, i) => (c === "#" ? [i] : []));
    return blocks.length === 0
      ? null
      : computeLayout(side, side, new Set(blocks)).numbers;
  }, [key, side]);
  const shape = { cols: side, rows: side };
  const word = [...letters].map((is, i) => ({
    is,
    square: at.row * side + at.col + i,
  }));
  const next =
    letters === ""
      ? at.row * side + (side - 1) / 2
      : !still && letters.length < side
        ? at.row * side + at.col + letters.length
        : null;
  const square = (at: number) => ({
    x: xOf(shape, at),
    y: yOf(shape, at),
    width: UNIT,
    height: UNIT,
  });
  return (
    <svg
      className="st-start-grid"
      viewBox={viewBoxOf(shape)}
      data-example={example || undefined}
      aria-hidden
    >
      {Array.from({ length: side * side }, (_, i) => (
        <rect key={i} className="st-start-square" {...square(i)} />
      ))}
      {word.map(({ square: at }) => (
        <rect key={at} className="st-start-word" {...square(at)} />
      ))}
      {next !== null && <rect className="st-start-cursor" {...square(next)} />}
      {drawn.blocks.map(({ row, col, on }, i) => (
        <rect
          // A place in the list is a square, which moves.
          key={i}
          className="st-start-block"
          data-off={!on || undefined}
          width={UNIT}
          height={UNIT}
          style={{
            transform: `translate(${col * UNIT}px, ${row * UNIT}px)`,
            transitionDelay: `${Math.round(
              Math.hypot(row - at.row, col - at.col) * STEP_MS,
            )}ms`,
          }}
        />
      ))}
      {numbers !== null && (
        <g key={key} className="st-start-numbers">
          {[...numbers].map(([cell, number]) => (
            <text
              key={cell}
              x={xOf(shape, cell) + PLACE.number.x}
              y={yOf(shape, cell) + PLACE.number.y}
              fontSize={PLACE.number.size}
              fontWeight={PLACE.number.weight}
            >
              {number}
            </text>
          ))}
        </g>
      )}
      <g data-part="letters" className="st-start-letters">
        {word.map(({ is, square: at }) => (
          <SquareValue
            key={at}
            value={is}
            left={xOf(shape, at)}
            top={yOf(shape, at)}
          />
        ))}
      </g>
      <rect
        className="st-start-frame"
        x={1}
        y={1}
        width={side * UNIT - 2}
        height={side * UNIT - 2}
      />
    </svg>
  );
}
