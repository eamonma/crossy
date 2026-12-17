// Prototype only (`?demo=reveal`, node 1b.1.1 Glaze). The deed's squares as porcelain tiles, drawn in
// the board's own SVG in square units over the squares they rose out of. glaze.ts says where each tile
// is; this draws it, by transform and opacity alone.
//
// Two ways to make the porcelain, picked with `porcelain=` in the address:
//   render  stills of one tile rendered in Blender (kiln/): the bisque, the glazed body's shading, the
//           satin and the shadow. The person's colour is a flat fill clipped to the tile, darkened by
//           the shading still and lit by the satin still laid over it, so no blend mode is needed.
//   drawn   the same layers drawn with SVG gradients alone, for comparison.
import bisqueUrl from "./kiln/bisque.webp";
import shadeUrl from "./kiln/shade.webp";
import sheenUrl from "./kiln/sheen.webp";
import shadowUrl from "./kiln/shadow.webp";
import type { Porcelain, Tile } from "./tileTypes";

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

const CLIP = "rv-tile-clip";

/** The shared definitions, once per board: the tile's outline and the drawn porcelain's lights. */
export function PorcelainDefs() {
  return (
    <defs>
      <clipPath id={CLIP}>
        <rect x={-HALF} y={-HALF} width={HALF * 2} height={HALF * 2} rx={RC} />
      </clipPath>
      <linearGradient id="rv-bq" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" style={{ stopColor: "var(--rv-bisque-hi)" }} />
        <stop offset="1" style={{ stopColor: "var(--rv-bisque-lo)" }} />
      </linearGradient>
      <linearGradient id="rv-bq-rim" x1="0" y1="0" x2="1" y2="1">
        <stop
          offset="0"
          style={{ stopColor: "var(--rv-light)", stopOpacity: 0.7 }}
        />
        <stop
          offset="0.5"
          style={{ stopColor: "var(--rv-light)", stopOpacity: 0 }}
        />
        <stop
          offset="1"
          style={{ stopColor: "var(--rv-dark)", stopOpacity: 0.35 }}
        />
      </linearGradient>
      <radialGradient id="rv-gz-shade" cx="0.45" cy="0.4" r="0.75">
        <stop
          offset="0.55"
          style={{ stopColor: "var(--rv-dark)", stopOpacity: 0 }}
        />
        <stop
          offset="1"
          style={{ stopColor: "var(--rv-dark)", stopOpacity: 0.4 }}
        />
      </radialGradient>
      <radialGradient id="rv-gz-sheen" cx="0.25" cy="0.2" r="0.7">
        <stop
          offset="0"
          style={{ stopColor: "var(--rv-light)", stopOpacity: 0.32 }}
        />
        <stop
          offset="1"
          style={{ stopColor: "var(--rv-light)", stopOpacity: 0 }}
        />
      </radialGradient>
      <filter id="rv-tile-blur" x="-50%" y="-50%" width="200%" height="200%">
        <feGaussianBlur stdDeviation="0.07" />
      </filter>
    </defs>
  );
}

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

const img = (href: string) => (
  <image
    href={href}
    x={-FRAME / 2}
    y={-FRAME / 2}
    width={FRAME}
    height={FRAME}
    preserveAspectRatio="none"
  />
);

/** A tile's shadow on the board: drawn under every tile, so a lifted one never shades its neighbour's
 * face. It lies further out the higher the tile is. */
export function TileShadow({
  tile,
  x,
  y,
  porcelain,
}: {
  tile: Tile;
  x: number;
  y: number;
  porcelain: Porcelain;
}) {
  if (tile.lift <= 0 || tile.opacity <= 0) return null;
  const off = CAST * (tile.lift - 1);
  return (
    <g
      transform={`translate(${x + 0.5 + off} ${y + 0.5 + off})`}
      opacity={q(tile.opacity * tile.lift)}
    >
      {porcelain === "render" ? (
        img(shadowUrl)
      ) : (
        <rect
          x={-HALF + CAST}
          y={-HALF + CAST}
          width={HALF * 2}
          height={HALF * 2}
          rx={RC}
          className="rv-tile-shadow"
          filter="url(#rv-tile-blur)"
        />
      )}
    </g>
  );
}

/** One tile: bisque, with its glaze over it as it lands, and the square's own letter on top. */
export function TileFace({
  tile,
  x,
  y,
  ch,
  num,
  porcelain,
}: {
  tile: Tile;
  x: number;
  y: number;
  ch: string;
  num: number | undefined;
  porcelain: Porcelain;
}) {
  if (tile.opacity <= 0) return null;
  const { lift, glaze, colors, turn } = tile;
  const s = 1 + GROW * lift;
  const at = `translate(${x + 0.5 + LEAN.x * lift} ${y + 0.5 + LEAN.y * lift}) rotate(${q(turn)}) scale(${s})`;
  const rendered = porcelain === "render";
  return (
    <g transform={at} opacity={q(tile.opacity)}>
      {rendered ? (
        img(bisqueUrl)
      ) : (
        <>
          <rect
            x={-HALF}
            y={-HALF}
            width={HALF * 2}
            height={HALF * 2}
            rx={RC}
            fill="url(#rv-bq)"
          />
          <rect
            x={-HALF + 0.02}
            y={-HALF + 0.02}
            width={HALF * 2 - 0.04}
            height={HALF * 2 - 0.04}
            rx={RC - 0.02}
            fill="none"
            stroke="url(#rv-bq-rim)"
            strokeWidth={0.04}
          />
        </>
      )}
      {glaze > 0 && colors.length > 0 && (
        <g opacity={q(glaze)}>
          <g clipPath={`url(#${CLIP})`}>
            <Bands colors={colors} />
          </g>
          {rendered ? (
            <>
              <g opacity={0.75}>{img(shadeUrl)}</g>
              {img(sheenUrl)}
            </>
          ) : (
            <>
              <rect
                x={-HALF}
                y={-HALF}
                width={HALF * 2}
                height={HALF * 2}
                rx={RC}
                fill="url(#rv-gz-shade)"
              />
              <rect
                x={-HALF}
                y={-HALF}
                width={HALF * 2}
                height={HALF * 2}
                rx={RC}
                fill="url(#rv-gz-sheen)"
              />
            </>
          )}
        </g>
      )}
      {num !== undefined && (
        <text
          className="rv-num rv-tile-num"
          x={-0.41}
          y={-0.23}
          fontSize={0.24}
        >
          {num}
        </text>
      )}
      <text className="rv-letter rv-letter-ink" x={0} y={0.29} fontSize={0.6}>
        {ch}
      </text>
    </g>
  );
}

const q = (x: number): number => Math.round(x * 1000) / 1000;
