// Prototype only (`?demo=reveal`). The finished board as every screen of the reveal draws it: the
// party TV's moonlit board (cool cells, bone letters), and over each square four lights the
// reveal plays on: a veil that steps it back, the neutral light of a deed's replay (bone, ink
// letters, no one's colour), a person's colour, and the house gold of the finish. One SVG in
// square units, so it is one picture at any size.
import { memo, useMemo } from "react";
import type { Puzzle } from "../../domain/types";
import type { Porcelain, Tile } from "./tileTypes";
import { PorcelainDefs, TileFace, TileShadow } from "./Porcelain";

export interface Paint {
  /** How far the square steps back, 0 to 1. */
  readonly veil: number;
  /** Neutral light: the deed's replay. */
  readonly lit: number;
  /** A person's colour over the square, and how much. */
  readonly color: string | null;
  readonly tint: number;
  /** The finish's gold. */
  readonly gold: number;
  /** Whether the square shows its letter (the last square, before it lands, does not). */
  readonly letter: boolean;
}

export const PLAIN: Paint = {
  veil: 0,
  lit: 0,
  color: null,
  tint: 0,
  gold: 0,
  letter: true,
};

export interface Contour {
  readonly cells: readonly number[];
  readonly color: string;
  readonly weight: number;
}

const Cell = memo(function Cell({
  x,
  y,
  ch,
  num,
  veil,
  lit,
  color,
  tint,
  gold,
  letter,
}: {
  x: number;
  y: number;
  ch: string;
  num: number | undefined;
  veil: number;
  lit: number;
  color: string | null;
  tint: number;
  gold: number;
  letter: boolean;
}) {
  // The letter turns to ink as the square under it turns light: under neutral light at once,
  // under a colour only as it nears full (a soft wash keeps bone letters).
  const light = Math.max(lit, Math.min(1, Math.max(0, (tint - 0.6) / 0.35)));
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect className="rv-cell" x={0.03} y={0.03} width={0.94} height={0.94} />
      {gold > 0 && (
        <rect
          className="rv-gold"
          x={0.03}
          y={0.03}
          width={0.94}
          height={0.94}
          opacity={gold}
        />
      )}
      {lit > 0 && (
        <rect
          className="rv-lit"
          x={0.03}
          y={0.03}
          width={0.94}
          height={0.94}
          opacity={lit}
        />
      )}
      {tint > 0 && color !== null && (
        <rect
          x={0.03}
          y={0.03}
          width={0.94}
          height={0.94}
          style={{ fill: color }}
          opacity={tint}
        />
      )}
      {num !== undefined && (
        <text
          className="rv-num"
          x={0.09}
          y={0.27}
          fontSize={0.24}
          opacity={1 - light * 0.6}
        >
          {num}
        </text>
      )}
      {letter && (
        <>
          <text
            className="rv-letter"
            x={0.5}
            y={0.79}
            fontSize={0.6}
            opacity={1 - light}
          >
            {ch}
          </text>
          {light > 0 && (
            <text
              className="rv-letter rv-letter-ink"
              x={0.5}
              y={0.79}
              fontSize={0.6}
              opacity={light}
            >
              {ch}
            </text>
          )}
        </>
      )}
      {veil > 0 && (
        <rect
          className="rv-veil"
          x={0}
          y={0}
          width={1}
          height={1}
          opacity={veil}
        />
      )}
    </g>
  );
});

export function Board({
  puzzle,
  letters,
  paint,
  contours = [],
  numbers = true,
  tiles = [],
  porcelain = "render",
  className,
}: {
  puzzle: Puzzle;
  letters: ReadonlyMap<number, string>;
  paint: (cell: number) => Paint;
  contours?: readonly Contour[];
  numbers?: boolean;
  /** Glaze's porcelain tiles over their squares (glaze.ts), shadows first, then faces. */
  tiles?: readonly Tile[];
  porcelain?: Porcelain;
  className?: string;
}) {
  const { cols, rows } = puzzle;
  const blocks = useMemo(() => {
    const out: number[] = [];
    for (const b of puzzle.blocks) out.push(b);
    return out;
  }, [puzzle]);
  const cells: React.ReactNode[] = [];
  for (let cell = 0; cell < cols * rows; cell++) {
    if (puzzle.blocks.has(cell)) continue;
    const p = paint(cell);
    cells.push(
      <Cell
        key={cell}
        x={cell % cols}
        y={Math.floor(cell / cols)}
        ch={letters.get(cell) ?? ""}
        num={numbers ? puzzle.numbers.get(cell) : undefined}
        veil={q(p.veil)}
        lit={q(p.lit)}
        color={p.color}
        tint={q(p.tint)}
        gold={q(p.gold)}
        letter={p.letter}
      />,
    );
  }
  return (
    <svg
      className={`rv-board ${className ?? ""}`}
      viewBox={`-0.06 -0.06 ${cols + 0.12} ${rows + 0.12}`}
      aria-hidden
    >
      <rect
        className="rv-frame"
        x={-0.06}
        y={-0.06}
        width={cols + 0.12}
        height={rows + 0.12}
      />
      {blocks.map((b) => (
        <rect
          key={b}
          className="rv-block"
          x={(b % cols) + 0.03}
          y={Math.floor(b / cols) + 0.03}
          width={0.94}
          height={0.94}
        />
      ))}
      {cells}
      {tiles.length > 0 && (
        <>
          <PorcelainDefs />
          {tiles.map((t) => (
            <TileShadow
              key={`s${t.cell}`}
              tile={t}
              x={t.cell % cols}
              y={Math.floor(t.cell / cols)}
              porcelain={porcelain}
            />
          ))}
          {/* The highest tiles last, so a lifted tile sits over a flush one. */}
          {[...tiles]
            .sort((a, b) => a.lift - b.lift)
            .map((t) => (
              <TileFace
                key={`t${t.cell}`}
                tile={t}
                x={t.cell % cols}
                y={Math.floor(t.cell / cols)}
                ch={letters.get(t.cell) ?? ""}
                num={numbers ? puzzle.numbers.get(t.cell) : undefined}
                porcelain={porcelain}
              />
            ))}
        </>
      )}
      {contours.map((c, i) => (
        <path
          key={i}
          className="rv-contour"
          d={contour(c.cells, cols)}
          style={{ stroke: c.color, strokeWidth: c.weight }}
        />
      ))}
    </svg>
  );
}

/** Lights in steps of a hundredth, so a still square does not redraw every frame. */
const q = (x: number): number =>
  Math.round(Math.min(1, Math.max(0, x)) * 100) / 100;

/** The outer edge of a set of squares, in square units. */
export function contour(cells: readonly number[], cols: number): string {
  const set = new Set(cells);
  const parts: string[] = [];
  for (const cell of set) {
    const x = cell % cols;
    const y = Math.floor(cell / cols);
    if (!set.has(cell - cols)) parts.push(`M${x} ${y}h1`);
    if (!set.has(cell + cols)) parts.push(`M${x} ${y + 1}h1`);
    if (x === 0 || !set.has(cell - 1)) parts.push(`M${x} ${y}v1`);
    if (x === cols - 1 || !set.has(cell + 1)) parts.push(`M${x + 1} ${y}v1`);
  }
  return parts.join("");
}
