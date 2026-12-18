// The finished board as the titles reveal stages it: the room's own board paint (the --cell-*,
// --stroke, --letter and --clue-number tokens, so it is the page's board in light or dark and the
// TV's moonlit one), and over each square the reveal's light: a veil that steps it back to the
// ground, and at the closing line and the rest everyone's colours together. The deed's squares are
// porcelain tiles over their sockets (Porcelain.tsx). One SVG in square units.
import { memo } from "react";
import type { Puzzle } from "../../domain/types";
import type { Tile } from "./glaze";
import type { Paint } from "./light";
import { Tiles } from "./Porcelain";

/** Lights in steps of a hundredth, so a still square does not redraw every frame. */
const q = (x: number): number =>
  Math.round(Math.min(1, Math.max(0, x)) * 100) / 100;

const letterSize = (length: number): number =>
  length <= 1 ? 0.6 : length === 2 ? 0.4 : length === 3 ? 0.3 : 0.24;

const Square = memo(function Square({
  x,
  y,
  ch,
  num,
  veil,
  color,
  tint,
}: {
  x: number;
  y: number;
  ch: string;
  num: number | undefined;
  veil: number;
  color: string | null;
  tint: number;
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
      <text
        className="tr-letter"
        x={0.5}
        y={0.89 - (ch.length > 1 ? 0.17 : 0)}
        fontSize={letterSize(ch.length)}
      >
        {ch}
      </text>
      {veil > 0 && (
        <rect className="tr-veil" width={1} height={1} opacity={veil} />
      )}
    </g>
  );
});

export function RevealBoard({
  puzzle,
  letters,
  paint,
  tiles,
}: {
  puzzle: Puzzle;
  letters: ReadonlyMap<number, string>;
  paint: (cell: number) => Paint;
  tiles: readonly Tile[];
}) {
  const { cols, rows } = puzzle;
  const squares: React.ReactNode[] = [];
  for (let cell = 0; cell < cols * rows; cell++) {
    const x = cell % cols;
    const y = Math.floor(cell / cols);
    if (puzzle.blocks.has(cell)) {
      // A block steps back with the board around it.
      const veil = q(paint(cell).veil);
      squares.push(
        <g key={cell} transform={`translate(${x} ${y})`}>
          <rect className="tr-block" width={1} height={1} />
          {veil > 0 && (
            <rect className="tr-veil" width={1} height={1} opacity={veil} />
          )}
        </g>,
      );
      continue;
    }
    const p = paint(cell);
    squares.push(
      <Square
        key={cell}
        x={x}
        y={y}
        ch={letters.get(cell) ?? ""}
        num={puzzle.numbers.get(cell)}
        veil={q(p.veil)}
        color={p.color}
        tint={q(p.tint)}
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
      <rect
        className="tr-edge"
        x={-0.015}
        y={-0.015}
        width={cols + 0.03}
        height={rows + 0.03}
      />
      <Tiles
        tiles={tiles}
        cols={cols}
        letters={letters}
        numbers={puzzle.numbers}
      />
    </svg>
  );
}
