// Prototype, throwaway: the finished board in square units, as RevealBoard draws it, with two tile
// layers in place of one: the tiles resting in the board under the stage's veil, and the tiles
// lifted over it. The tiles are the shipped porcelain (endgame/titles/Porcelain.tsx), unchanged.
import { memo } from "react";
import type { Puzzle } from "../../domain/types";
import { Tiles } from "../../endgame/titles/Porcelain";
import type { Frame } from "./directions";

const q = (x: number): number =>
  Math.round(Math.min(1, Math.max(0, x)) * 100) / 100;

const letterSize = (length: number): number =>
  length <= 1 ? 0.6 : length === 2 ? 0.4 : length === 3 ? 0.3 : 0.24;

const Square = memo(function Square({
  x,
  y,
  ch,
  num,
  color,
  tint,
  letter,
}: {
  x: number;
  y: number;
  ch: string;
  num: number | undefined;
  color: string | null;
  tint: number;
  letter: number;
}) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect className="tr-cell" width={1} height={1} />
      {tint > 0 && color !== null && (
        <rect
          x={0.01}
          y={0.01}
          width={0.98}
          height={0.98}
          style={{ fill: color }}
          opacity={tint}
        />
      )}
      {num !== undefined && (
        <text className="tr-num" x={0.06} y={0.28} fontSize={0.27}>
          {num}
        </text>
      )}
      {letter > 0 && (
        <text
          className="tr-letter"
          x={0.5}
          y={0.89 - (ch.length > 1 ? 0.17 : 0)}
          fontSize={letterSize(ch.length)}
          opacity={letter}
        >
          {ch}
        </text>
      )}
    </g>
  );
});

const Veil = memo(function Veil({
  x,
  y,
  v,
}: {
  x: number;
  y: number;
  v: number;
}) {
  return (
    <rect className="tr-veil" x={x} y={y} width={1} height={1} opacity={v} />
  );
});

export function Board({
  puzzle,
  letters,
  frame,
  moon,
}: {
  puzzle: Puzzle;
  letters: ReadonlyMap<number, string>;
  frame: Frame;
  /** The night's low key on resting porcelain: a veil every tiled square wears at least. */
  moon: number;
}) {
  const { cols, rows } = puzzle;
  const covered = new Set<number>();
  for (const t of frame.under) if (t.opacity >= 0.999) covered.add(t.cell);
  const tiled = new Set(frame.under.map((t) => t.cell));
  const squares: React.ReactNode[] = [];
  const veils: React.ReactNode[] = [];
  for (let cell = 0; cell < cols * rows; cell++) {
    const x = cell % cols;
    const y = Math.floor(cell / cols);
    const v = q(Math.max(frame.veil(cell), tiled.has(cell) ? moon : 0));
    if (v > 0) veils.push(<Veil key={cell} x={x} y={y} v={v} />);
    if (puzzle.blocks.has(cell)) {
      squares.push(
        <rect
          key={cell}
          className="tr-block"
          x={x}
          y={y}
          width={1}
          height={1}
        />,
      );
      continue;
    }
    const f = frame.flat(cell);
    const hidden = covered.has(cell);
    squares.push(
      <Square
        key={cell}
        x={x}
        y={y}
        ch={letters.get(cell) ?? ""}
        num={hidden ? undefined : puzzle.numbers.get(cell)}
        color={f.color}
        tint={hidden ? 0 : q(f.tint)}
        letter={hidden ? 0 : q(f.letter)}
      />,
    );
  }
  return (
    <svg
      className="tr-board ph-no-capture"
      viewBox={`-0.03 -0.03 ${cols + 0.06} ${rows + 0.06}`}
      aria-hidden
    >
      {squares}
      <Tiles
        tiles={frame.under}
        cols={cols}
        letters={letters}
        numbers={puzzle.numbers}
      />
      {veils}
      <rect
        className="tr-edge"
        x={-0.015}
        y={-0.015}
        width={cols + 0.03}
        height={rows + 0.03}
      />
      <Tiles
        tiles={frame.over}
        cols={cols}
        letters={letters}
        numbers={puzzle.numbers}
      />
    </svg>
  );
}
