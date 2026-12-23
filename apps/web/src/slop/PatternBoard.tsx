// The board before it has a letter: patterns of black squares becoming one another, then the one settled,
// where each person picks a square to start on. It is drawn in the solving board's own units, stroke and
// frame (ui/CrosswordGrid.tsx), so the game's board lands exactly over it.
import { useMemo } from "react";
import type { KeyboardEvent, MouseEvent } from "react";
import { Copy } from "@crossy/copy/web";
import type { Mask } from "@crossy/protocol";
import { computeLayout } from "../domain/layout";
import { PLACE } from "../grid/corners";
import { UNIT, squareAt, viewBoxOf, xOf, yOf } from "../grid/units";
import type { Block } from "./patterns";

/** A square somebody picked. */
export interface Picked {
  readonly cell: number;
  readonly color: string;
  readonly yours: boolean;
}

export const blocksIn = (mask: Mask): ReadonlySet<number> =>
  new Set([...mask.join("")].flatMap((c, cell) => (c === "#" ? [cell] : [])));

const ARROWS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowRight: [1, 0],
  ArrowLeft: [-1, 0],
  ArrowDown: [0, 1],
  ArrowUp: [0, -1],
};

/** The next white square from one, going the way an arrow points, or null at the edge. */
export function nextOpen(
  mask: Mask,
  from: number,
  [dx, dy]: readonly [number, number],
): number | null {
  const cols = mask[0]!.length;
  let col = (from % cols) + dx;
  let row = Math.floor(from / cols) + dy;
  while (mask[row]?.[col] !== undefined) {
    if (mask[row]![col] === ".") return row * cols + col;
    col += dx;
    row += dy;
  }
  return null;
}

export function PatternBoard({
  size,
  blocks,
  mask,
  picked,
  onPick,
  playing = false,
}: {
  size: number;
  blocks: readonly Block[];
  /** The puzzle's pattern, once settled: numbers show, and a square can be picked. */
  mask: Mask | null;
  picked: readonly Picked[];
  onPick: ((cell: number) => void) | null;
  /** There is a game on the board, which has the arrow keys. A square can still be pressed. */
  playing?: boolean;
}) {
  const shape = { cols: size, rows: size };
  const numbers = useMemo(
    () =>
      mask === null ? null : computeLayout(size, size, blocksIn(mask)).numbers,
    [mask, size],
  );
  const lattice = useMemo(
    () =>
      Array.from({ length: size * size }, (_, cell) => (
        <rect
          key={cell}
          x={xOf({ cols: size }, cell)}
          y={yOf({ cols: size }, cell)}
          width={UNIT}
          height={UNIT}
        />
      )),
    [size],
  );

  const press = (e: MouseEvent<SVGSVGElement>): void => {
    const hit = squareAt(
      shape,
      e.currentTarget.getBoundingClientRect(),
      e.clientX,
      e.clientY,
    );
    if (hit !== null && mask?.[hit.row]?.[hit.col] === ".")
      onPick?.(hit.square);
  };
  const key = (e: KeyboardEvent): void => {
    const way = ARROWS[e.key];
    if (way === undefined || mask === null || onPick === null) return;
    e.preventDefault();
    const mine = picked.find(({ yours }) => yours)?.cell;
    const next =
      mine === undefined
        ? mask.join("").indexOf(".")
        : nextOpen(mask, mine, way);
    if (next !== null) onPick(next);
  };

  const picks = onPick !== null && mask !== null;
  return (
    <div
      className="slop-pattern ph-no-capture"
      role={picks ? "group" : "img"}
      aria-label={
        mask === null
          ? Copy.slop.say.trying
          : playing
            ? Copy.slop.say.snakeBoard({ cols: size, rows: size })
            : Copy.slop.say.board({ cols: size, rows: size })
      }
      data-testid="slop-pattern"
      data-picks={picks || undefined}
      tabIndex={picks ? 0 : undefined}
      onKeyDown={picks && !playing ? key : undefined}
    >
      <svg
        aria-hidden
        viewBox={viewBoxOf(shape)}
        onClick={picks ? press : undefined}
      >
        <g className="slop-lattice">{lattice}</g>
        {picked
          .filter(({ yours }) => !yours)
          .map(({ cell, color }) => (
            <g key={`${cell} ${color}`} fill={color}>
              <rect
                x={xOf(shape, cell)}
                y={yOf(shape, cell)}
                width={UNIT}
                height={UNIT}
                opacity={0.24}
              />
              <path
                d={`M${xOf(shape, cell) + UNIT} ${yOf(shape, cell) + UNIT * 0.6}v${UNIT * 0.4}h${-UNIT * 0.4}z`}
              />
            </g>
          ))}
        {numbers !== null &&
          [...numbers].map(([cell, number]) => (
            <text
              key={cell}
              className="slop-number"
              x={xOf(shape, cell) + PLACE.number.x}
              y={yOf(shape, cell) + PLACE.number.y}
              fontSize={PLACE.number.size}
              fontWeight={PLACE.number.weight}
              // They come in from the top left, as a page is read.
              style={{
                animationDelay: `${((cell % size) + Math.floor(cell / size)) * 28}ms`,
              }}
            >
              {number}
            </text>
          ))}
        {blocks.map(({ row, col, on }, i) => (
          <rect
            // A place in the list is a square, which moves.
            key={i}
            className="slop-block"
            data-off={!on || undefined}
            width={UNIT}
            height={UNIT}
            style={{
              transform: `translate(${col * UNIT}px, ${row * UNIT}px)`,
              transitionDelay: `${(i * 37) % 180}ms`,
            }}
          />
        ))}
        {picked
          .filter(({ yours }) => yours)
          .map(({ cell, color }) => (
            <rect
              key="yours"
              data-testid="slop-start"
              x={xOf(shape, cell) + 1.5}
              y={yOf(shape, cell) + 1.5}
              width={UNIT - 3}
              height={UNIT - 3}
              fill="none"
              stroke={color}
              strokeWidth={3}
            />
          ))}
        <rect
          className="slop-frame"
          x={1}
          y={1}
          width={size * UNIT - 2}
          height={size * UNIT - 2}
        />
      </svg>
    </div>
  );
}
