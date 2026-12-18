// The deed's squares as porcelain tiles (glaze.ts), drawn in an SVG in square units over the squares
// they rose out of, by transform and opacity alone. The porcelain is four stills of one tile rendered
// in Blender (kiln/, rebuilt by kiln/render.sh): the bisque, the glazed body's shading, the satin and
// the shadow. The person's colour is a flat fill clipped to the tile, darkened by the shading still
// and lit by the satin still laid over it, so no blend mode is needed and one set of stills serves
// every square, size and colour.
import { useId } from "react";
import bisqueUrl from "./kiln/bisque.webp";
import shadeUrl from "./kiln/shade.webp";
import sheenUrl from "./kiln/sheen.webp";
import shadowUrl from "./kiln/shadow.webp";
import type { Tile } from "./glaze";

/** Half a tile's side and its corner: the render's own (kiln/tile.py HALF, RC). */
const HALF = 0.47;
const RC = 0.11;
/** The render's frame: 1.6 squares across, centred on the tile. */
const FRAME = 1.6;
/** Up, a tile grows toward the eye and leans away from the key, at the upper left. */
const GROW = 0.12;
const LEAN = { x: -0.03, y: -0.06 };
/** Its shadow lies this far down and right of a tile that is all the way up (tile.py LIFT). */
const CAST = 0.13;

const q = (x: number): number => Math.round(x * 1000) / 1000;

const still = (href: string) => (
  <image
    href={href}
    x={-FRAME / 2}
    y={-FRAME / 2}
    width={FRAME}
    height={FRAME}
    preserveAspectRatio="none"
  />
);

/** Equal diagonal bands across a tile, one per colour: a shared title's people, no share larger. */
function Bands({ colors }: { colors: readonly string[] }) {
  if (colors.length === 1)
    return (
      <rect
        x={-HALF}
        y={-HALF}
        width={HALF * 2}
        height={HALF * 2}
        style={{ fill: colors[0] }}
      />
    );
  // The tile's diagonal, top left to bottom right, cut into equal lengths.
  const lo = -2 * HALF;
  const span = (4 * HALF) / colors.length;
  return (
    <>
      {colors.map((c, i) => {
        const a = lo + i * span;
        const b = a + span + 0.004;
        return (
          <polygon
            key={i}
            points={`${a + 2},-2 ${b + 2},-2 ${b - 2},2 ${a - 2},2`}
            style={{ fill: c }}
          />
        );
      })}
    </>
  );
}

/** A tile's shadow on the board, further out the higher it is: drawn under every tile, so a lifted
 * one never shades its neighbour's face. */
function TileShadow({ tile, x, y }: { tile: Tile; x: number; y: number }) {
  if (tile.lift <= 0 || tile.opacity <= 0) return null;
  const off = CAST * (tile.lift - 1);
  return (
    <g
      transform={`translate(${x + 0.5 + off} ${y + 0.5 + off})`}
      opacity={q(tile.opacity * tile.lift)}
    >
      {still(shadowUrl)}
    </g>
  );
}

/** Letters smaller as a rebus entry grows, in square units. */
const letterSize = (length: number): number =>
  length <= 1 ? 0.6 : length === 2 ? 0.4 : length === 3 ? 0.3 : 0.24;

/** One tile: bisque, its glaze over it as it lands, and the square's own letter on top. */
function TileFace({
  tile,
  x,
  y,
  ch,
  num,
  clip,
}: {
  tile: Tile;
  x: number;
  y: number;
  ch: string;
  num: number | undefined;
  clip: string;
}) {
  if (tile.opacity <= 0) return null;
  const { lift, glaze, colors, turn } = tile;
  const s = 1 + GROW * lift;
  const at = `translate(${x + 0.5 + LEAN.x * lift} ${y + 0.5 + LEAN.y * lift}) rotate(${q(turn)}) scale(${q(s)})`;
  return (
    <g transform={at} opacity={q(tile.opacity)}>
      {still(bisqueUrl)}
      {glaze > 0 && colors.length > 0 && (
        <g opacity={q(glaze)}>
          <g clipPath={`url(#${clip})`}>
            <Bands colors={colors} />
          </g>
          <g opacity={0.75}>{still(shadeUrl)}</g>
          {still(sheenUrl)}
        </g>
      )}
      {num !== undefined && (
        <text className="tr-tile-num" x={-0.41} y={-0.23} fontSize={0.24}>
          {num}
        </text>
      )}
      <text
        className="tr-tile-letter"
        x={0}
        y={0.29 - (ch.length > 1 ? 0.12 : 0)}
        fontSize={letterSize(ch.length)}
      >
        {ch}
      </text>
    </g>
  );
}

/** Every tile on a board whose squares are one unit: shadows first, then the faces, the highest
 * last, so a lifted tile sits over a flush one. */
export function Tiles({
  tiles,
  cols,
  letters,
  numbers,
}: {
  tiles: readonly Tile[];
  cols: number;
  letters: ReadonlyMap<number, string>;
  numbers: ReadonlyMap<number, number> | null;
}) {
  const clip = `tr-tile-${useId().replace(/:/g, "")}`;
  if (tiles.length === 0) return null;
  const xy = (cell: number) => ({ x: cell % cols, y: Math.floor(cell / cols) });
  return (
    <g className="tr-tiles">
      <defs>
        <clipPath id={clip}>
          <rect
            x={-HALF}
            y={-HALF}
            width={HALF * 2}
            height={HALF * 2}
            rx={RC}
          />
        </clipPath>
      </defs>
      {tiles.map((t) => (
        <TileShadow key={`s${t.cell}`} tile={t} {...xy(t.cell)} />
      ))}
      {[...tiles]
        .sort((a, b) => a.lift - b.lift)
        .map((t) => (
          <TileFace
            key={`t${t.cell}`}
            tile={t}
            {...xy(t.cell)}
            ch={letters.get(t.cell) ?? ""}
            num={numbers?.get(t.cell)}
            clip={clip}
          />
        ))}
    </g>
  );
}
