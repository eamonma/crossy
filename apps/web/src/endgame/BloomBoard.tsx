// The finish bloom: the solved board fills with its people's colours along a diagonal, holds them full with the
// letters out of sight, and lets them go into a blurred field under the letters. It plays once, as it mounts, and
// says when the colours have let go; the finished board is under it by then (bloom.ts). Under reduced motion it is
// there already let go.
//
// Square by square it is the solve board's own drawing (CrosswordGrid's cells, paints and numbers), with a layer
// of colour over each. Letters come from the board (INV-6).
import { useEffect, useId, useMemo, useRef } from "react";
import type { Puzzle } from "../domain/types";
import { PLACE } from "../grid/corners";
import { useHands } from "../grid/hands";
import { HandLetter } from "../grid/parts/HandLetter";
import { SquareValue } from "../grid/parts/SquareValue";
import { UNIT, viewBoxOf, xOf, yOf } from "../grid/units";
import {
  BLOOM_SPREAD_MS,
  bloomCells,
  bloomDelay,
  blurOverscan,
  blurRadius,
  JITTER_MS,
  MELT_DELAY_MS,
  MELT_EASE,
  MELT_FADE_MS,
  overscanTintRect,
  PEAK_HOLD_MS,
  SETTLED_WASH_ALPHA,
  settleDelay,
} from "./bloomDrawing";
import type { BloomCell } from "./bloomDrawing";
import type { Owners } from "./owners";

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** How much of a square's colour and of its letter shows. */
interface Look {
  readonly color: number;
  readonly letter: number;
}
const SOLVED: Look = { color: 0, letter: 1 };
const FULL: Look = { color: 1, letter: 0 };

export function BloomBoard({
  puzzle,
  letters,
  owners,
  colors,
  onSettled,
  ariaLabel,
}: {
  readonly puzzle: Puzzle;
  readonly letters: ReadonlyMap<number, string>;
  readonly owners: Owners;
  /** Each person's colour, by user id. */
  readonly colors: ReadonlyMap<string, string>;
  /** The colours have let go. */
  readonly onSettled: () => void;
  readonly ariaLabel: string;
}) {
  const { cols, rows } = puzzle;
  const hands = useHands();
  const cells = useMemo(
    () =>
      bloomCells({
        cols,
        rows,
        blocks: puzzle.blocks,
        letters,
        owners,
        colors,
      }),
    [cols, rows, puzzle.blocks, letters, owners, colors],
  );

  const rectRefs = useRef(new Map<number, SVGRectElement>());
  const letterRefs = useRef(new Map<number, SVGElement>());
  const blurLayerRef = useRef<SVGGElement | null>(null);
  // Several of these may share a page, and useId's own delimiters are not for a url(#...).
  const uid = useId().replace(/[^a-zA-Z0-9-]/g, "");
  const clipId = `mosaic-clip-${uid}`;
  const filterId = `mosaic-blur-${uid}`;

  // Read as they are when a beat comes. The sweep must not start again because a colour or a letter was handed
  // down anew, so neither is among what the effect below depends on; a new colour repaints where it stands.
  const now = useRef({ cells, onSettled });
  now.current = { cells, onSettled };

  useEffect(() => {
    const { cells } = now.current;
    const show = (
      look: Look,
      /** When each square's turn comes, or null for all of them at once with no fade. */
      turn: ((cell: BloomCell) => number) | null,
    ): void => {
      for (const cell of cells)
        for (const [el, opacity] of [
          [rectRefs.current.get(cell.index), look.color],
          [letterRefs.current.get(cell.index), look.letter],
        ] as const) {
          if (el === undefined) continue;
          el.style.transition = turn === null ? "none" : "";
          el.style.transitionDelay = `${turn?.(cell) ?? 0}ms`;
          el.style.opacity = String(opacity);
        }
    };
    const showBlur = (opacity: number, transition: string): void => {
      const layer = blurLayerRef.current;
      if (layer === null) return;
      layer.style.transition = transition;
      layer.style.opacity = String(opacity);
    };

    show(SOLVED, null);
    if (prefersReducedMotion()) {
      showBlur(SETTLED_WASH_ALPHA, "none");
      now.current.onSettled();
      return;
    }
    showBlur(0, "none");
    // A little luck in each square's turn, so it reads as colour caught in air and not as a wipe.
    const jitter = new Map(cells.map(({ index }) => [index, Math.random()]));
    const timers: number[] = [];
    // A frame later, so there is something to fade from.
    timers.push(
      window.setTimeout(() => {
        show(FULL, ({ index, col, row }) =>
          bloomDelay(col, row, cols, rows, jitter.get(index) ?? 0),
        );
        timers.push(
          window.setTimeout(
            () => {
              show(SOLVED, ({ col, row }) => settleDelay(col, row, cols, rows));
              showBlur(
                SETTLED_WASH_ALPHA,
                `opacity ${MELT_FADE_MS}ms ${MELT_EASE} ${MELT_DELAY_MS}ms`,
              );
              now.current.onSettled();
            },
            // The last square's turn, and its fade (styles.css, .mosaic-color).
            BLOOM_SPREAD_MS + JITTER_MS + 480 + PEAK_HOLD_MS,
          ),
        );
      }, 32),
    );
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [cols, rows]);

  return (
    <svg
      className="board board-mosaic ph-no-capture"
      viewBox={viewBoxOf(puzzle)}
      role="img"
      aria-label={ariaLabel}
    >
      <defs>
        {/* The blurred layer clips to the board rect, so the overscanned edge tints feed the blur
            without ever painting past the frame. The generous filter region keeps the gaussian
            from clipping its own falloff inside the layer. */}
        <clipPath id={clipId}>
          <rect x={0} y={0} width={cols * UNIT} height={rows * UNIT} />
        </clipPath>
        <filter id={filterId} x="-15%" y="-15%" width="130%" height="130%">
          <feGaussianBlur stdDeviation={blurRadius(UNIT)} />
        </filter>
      </defs>

      {(() => {
        const nodes = [];
        for (let index = 0; index < cols * rows; index += 1) {
          const x = xOf(puzzle, index);
          const y = yOf(puzzle, index);
          const isBlock = puzzle.blocks.has(index);
          nodes.push(
            <rect
              key={`bg-${index}`}
              x={x}
              y={y}
              width={UNIT}
              height={UNIT}
              fill={`var(--cell-${isBlock ? "block" : "default"})`}
              stroke="var(--stroke)"
              strokeWidth={0.6}
            />,
          );
        }
        return nodes;
      })()}

      {/* The full colours. */}
      {cells.map((cell) =>
        cell.color === null ? null : (
          <rect
            key={`tint-${cell.index}`}
            ref={(el) => {
              if (el) rectRefs.current.set(cell.index, el);
              else rectRefs.current.delete(cell.index);
            }}
            className="mosaic-color"
            x={cell.col * UNIT}
            y={cell.row * UNIT}
            width={UNIT}
            height={UNIT}
            fill={cell.color}
            style={{ opacity: 0 }}
          />
        ),
      )}

      {/* The same colours blurred, which the full ones let go into. Squares at the board's edge reach past it, and
          the clip takes that off again, so the blur stays full at the frame. */}
      <g ref={blurLayerRef} clipPath={`url(#${clipId})`} style={{ opacity: 0 }}>
        <g filter={`url(#${filterId})`}>
          {cells.map((cell) => {
            if (cell.color === null) return null;
            const r = overscanTintRect(
              cell.col,
              cell.row,
              cols,
              rows,
              UNIT,
              blurOverscan(UNIT),
            );
            return (
              <rect
                key={`blur-${cell.index}`}
                x={r.x}
                y={r.y}
                width={r.width}
                height={r.height}
                fill={cell.color}
              />
            );
          })}
        </g>
      </g>

      {/* Blocks redrawn crisp above the blur, so the colours read as flowing behind the
          block grid instead of smearing over it. */}
      {(() => {
        const nodes = [];
        for (const index of puzzle.blocks) {
          nodes.push(
            <rect
              key={`block-${index}`}
              x={xOf(puzzle, index)}
              y={yOf(puzzle, index)}
              width={UNIT}
              height={UNIT}
              fill="var(--cell-block)"
              stroke="var(--stroke)"
              strokeWidth={0.6}
            />,
          );
        }
        return nodes;
      })()}

      {cells.map((cell) => {
        const x = cell.col * UNIT;
        const y = cell.row * UNIT;
        const number = puzzle.numbers.get(cell.index);
        const hand = hands.get(cell.index);
        const letter = {
          left: x,
          top: y,
          ref: (el: SVGElement | null) => {
            if (el) letterRefs.current.set(cell.index, el);
            else letterRefs.current.delete(cell.index);
          },
          className: "mosaic-letter",
          fill: "var(--letter)",
          style: { opacity: 1 },
        };
        return (
          <g key={cell.index}>
            {number !== undefined && (
              <text
                x={x + PLACE.number.x}
                y={y + PLACE.number.y}
                fontSize={PLACE.number.size}
                fontWeight={PLACE.number.weight}
                fill="var(--clue-number)"
              >
                {number}
              </text>
            )}
            {cell.letter !== null &&
              (hand === undefined ? (
                <SquareValue value={cell.letter} {...letter} />
              ) : (
                <HandLetter path={hand.path} value={cell.letter} {...letter} />
              ))}
          </g>
        );
      })}

      {/* The v2 outer frame, the same quiet 2-unit rule CrosswordGrid closes the board with. */}
      <rect
        className="board-frame"
        x={1}
        y={1}
        width={cols * UNIT - 2}
        height={rows * UNIT - 2}
        fill="none"
        stroke="var(--board-frame)"
        strokeWidth={2}
        pointerEvents="none"
      />
    </svg>
  );
}
