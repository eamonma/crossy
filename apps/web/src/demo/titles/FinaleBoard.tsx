// Prototype only (`?demo=titles`). The TV's finished board for the finale: the party TV's own
// FinishBoard grammar (the endgame's stage board, each letter over a wash of whoever wrote it,
// the bloom over it on the finish), with one more layer the finale draws on: some squares lit,
// the rest stepped back under a veil, and the squares a title is about outlined in its person's
// colour, one contour around them.
import { useLayoutEffect, useMemo, useRef } from "react";
import type { CSSProperties } from "react";
import { Copy } from "@crossy/copy/web";
import type { Puzzle } from "../../domain/types";
import type { BloomPhase } from "../../endgame/bloom";
import { StageBoard } from "../../endgame/StageBoard";
import type { StageBoardApi } from "../../endgame/StageBoard";

/** One square in the board's SVG units (StageBoard's and FinishBoard's). */
export const CELL = 36;
const NO_DOTS: ReadonlySet<number> = new Set();
const BLOOM_MIX = 38;

type Standing = NonNullable<Parameters<StageBoardApi["set"]>[1]>;

export interface Outline {
  readonly cells: readonly number[];
  readonly color: string;
  /** Drawn at full weight; otherwise thin, for a card that has already landed. */
  readonly strong: boolean;
}

export interface Lighting {
  /** Squares kept in full light; null lights the whole board. */
  readonly lit: ReadonlySet<number> | null;
  /** How far the rest steps back, 0 to 1. */
  readonly veil: number;
  /** A wash over each lit square in its writer's colour, 0 for none. */
  readonly wash: number;
  readonly outlines: readonly Outline[];
}

export const PLAIN: Lighting = { lit: null, veil: 0, wash: 0, outlines: [] };

export function FinaleBoard({
  puzzle,
  letters,
  writers,
  colorOf,
  bloom,
  lighting,
  reduced,
}: {
  puzzle: Puzzle;
  letters: ReadonlyMap<number, string>;
  writers: ReadonlyMap<number, string>;
  colorOf: (userId: string | null) => string;
  bloom: BloomPhase;
  lighting: Lighting;
  reduced: boolean;
}) {
  const api = useRef<StageBoardApi>(null);
  const { cols, rows } = puzzle;

  useLayoutEffect(() => {
    const board = api.current;
    if (board === null) return;
    for (let cell = 0; cell < cols * rows; cell++) {
      if (puzzle.blocks.has(cell)) continue;
      const value = letters.get(cell);
      const userId = writers.get(cell);
      if (value === undefined || userId === undefined) {
        board.set(cell, null);
        continue;
      }
      const ev: Standing = {
        cell,
        userId,
        value,
        atSeconds: 0,
        correct: true,
        first: true,
      };
      board.set(cell, ev);
    }
    board.setRest(true);
  }, [letters, writers, colorOf, puzzle, cols, rows]);

  const white = useMemo(() => {
    const out: number[] = [];
    for (let cell = 0; cell < cols * rows; cell++)
      if (!puzzle.blocks.has(cell)) out.push(cell);
    return out;
  }, [puzzle, cols, rows]);

  const field = useMemo(
    () =>
      white.map((cell) => {
        const who = writers.get(cell) ?? null;
        return (
          <rect
            key={cell}
            x={(cell % cols) * CELL}
            y={Math.floor(cell / cols) * CELL}
            width={CELL}
            height={CELL}
            style={{
              fill:
                who === null
                  ? "var(--tv-gold-anchor)"
                  : `color-mix(in oklch, ${colorOf(who)} ${BLOOM_MIX}%, var(--tv-gold-anchor))`,
            }}
          />
        );
      }),
    [white, writers, colorOf, cols],
  );

  const { lit, veil, wash, outlines } = lighting;
  return (
    <div className="tv-layer">
      <StageBoard
        ref={api}
        puzzle={puzzle}
        log={null}
        letters={letters}
        colorOf={colorOf}
        dots={NO_DOTS}
        interactive={false}
        label={Copy.solve.grid.name({ cols, rows })}
      />
      {bloom !== "gone" && (
        <svg
          className="tv-overlay tv-bloom"
          data-bloom={bloom}
          viewBox={`0 0 ${cols * CELL} ${rows * CELL}`}
          aria-hidden
        >
          {field}
        </svg>
      )}
      <svg
        className="tv-overlay tvp-light"
        data-reduced={reduced || undefined}
        viewBox={`0 0 ${cols * CELL} ${rows * CELL}`}
        aria-hidden
      >
        {white.map((cell) => {
          const on = lit === null || lit.has(cell);
          const who = writers.get(cell) ?? null;
          return (
            <g key={cell}>
              <rect
                className="tvp-wash"
                x={(cell % cols) * CELL}
                y={Math.floor(cell / cols) * CELL}
                width={CELL}
                height={CELL}
                style={{
                  fill: who === null ? "transparent" : colorOf(who),
                  opacity: on ? wash : 0,
                }}
              />
              <rect
                className="tvp-veil"
                x={(cell % cols) * CELL}
                y={Math.floor(cell / cols) * CELL}
                width={CELL}
                height={CELL}
                style={{ opacity: on ? 0 : veil }}
              />
            </g>
          );
        })}
        {outlines.map((o, i) => (
          <path
            key={i}
            className="tvp-outline"
            data-strong={o.strong || undefined}
            d={contour(o.cells, cols)}
            style={{ "--who": o.color } as CSSProperties}
          />
        ))}
      </svg>
    </div>
  );
}

/** The outer edge of a set of squares, as one path of unit edges in board units: every side of a
 * square whose neighbour across it is not in the set. */
export function contour(cells: readonly number[], cols: number): string {
  const set = new Set(cells);
  const parts: string[] = [];
  for (const cell of set) {
    const x = (cell % cols) * CELL;
    const y = Math.floor(cell / cols) * CELL;
    const c = cell % cols;
    if (!set.has(cell - cols)) parts.push(`M${x} ${y}h${CELL}`);
    if (!set.has(cell + cols)) parts.push(`M${x} ${y + CELL}h${CELL}`);
    if (c === 0 || !set.has(cell - 1)) parts.push(`M${x} ${y}v${CELL}`);
    if (c === cols - 1 || !set.has(cell + 1))
      parts.push(`M${x + CELL} ${y}v${CELL}`);
  }
  return parts.join("");
}

/** The centre of a set of squares, as fractions of the board's width and height. */
export function centreOf(
  cells: readonly number[],
  cols: number,
  rows: number,
): { x: number; y: number } {
  if (cells.length === 0) return { x: 0.5, y: 0.5 };
  let x = 0;
  let y = 0;
  for (const cell of cells) {
    x += (cell % cols) + 0.5;
    y += Math.floor(cell / cols) + 0.5;
  }
  return { x: x / cells.length / cols, y: y / cells.length / rows };
}
