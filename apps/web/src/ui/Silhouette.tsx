// The puzzle's face: its black-square pattern rendered small, ink on paper. The mask is the
// server-derived silhouette (PROTOCOL section 12), an array of row strings of `#` (block) and
// `.` (playable); this draws it as an SVG grid in the silhouette's own tones (styles.css
// `--silhouette-*`): the board's look on the light ground, softly lit tiles over dark blocks on
// the dark ground, where the board's tones left the pattern at 1.2:1. No letters, no
// numbers, no circles: the mask carries the pattern only, and the artwork is exactly that
// pattern. One strong object per card; typography does the rest.
import { useMemo } from "react";

/** The two glyphs a mask row is built from (PROTOCOL section 12). */
const BLOCK = "#";

interface Props {
  /** The black-square silhouette: `rows` strings, each `cols` chars of `#`/`.`. */
  mask: readonly string[];
  /**
   * The grid frame around the cells: drawn by default so a small silhouette reads as a board,
   * dropped for the tight index rows where a bare pattern sits quieter.
   */
  framed?: boolean;
  /**
   * A dimmed rendering for a room that is quietly done. Completion is calm, not loud: the
   * silhouette recedes rather than gaining a badge, so the shelf stays even. The dim is the
   * `--silhouette-terminal-opacity` token, which keeps the pattern at 2:1 or better.
   */
  muted?: boolean;
  className?: string;
}

/** One black square to paint, in mask (col, row) coordinates. */
interface Block {
  x: number;
  y: number;
}

/** Parse the mask once into geometry and the set of black squares to draw. */
function readMask(mask: readonly string[]): {
  cols: number;
  rows: number;
  blocks: Block[];
} {
  const rows = mask.length;
  const cols = rows === 0 ? 0 : mask[0]!.length;
  const blocks: Block[] = [];
  for (let y = 0; y < rows; y += 1) {
    const row = mask[y]!;
    for (let x = 0; x < row.length; x += 1) {
      if (row[x] === BLOCK) blocks.push({ x, y });
    }
  }
  return { cols, rows, blocks };
}

/**
 * Render the silhouette as an inline SVG. The open field is one background rect in
 * `--silhouette-open`; each black square is a rect in `--silhouette-block`; a hairline lattice in
 * `--silhouette-line` and an optional frame in `--silhouette-frame` so the pattern sits on a
 * field, not on a void. The viewBox
 * is the mask's own cell units, so the same component scales from a 40px card thumbnail to a
 * larger hero tile with no per-size math. `aria-hidden`: the pattern is decorative, and the
 * card's name and facts carry the accessible label.
 */
export function Silhouette({
  mask,
  framed = true,
  muted = false,
  className,
}: Props) {
  const { cols, rows, blocks } = useMemo(() => readMask(mask), [mask]);
  if (cols === 0 || rows === 0) {
    // A degenerate mask never ships (ingestion always produces geometry), but a blank paper
    // tile is the calm fallback if one ever did, never a broken box.
    return (
      <div
        className={className}
        style={{ background: "var(--silhouette-open)" }}
        aria-hidden
      />
    );
  }
  return (
    <svg
      className={className}
      viewBox={`0 0 ${cols} ${rows}`}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden
      style={{
        opacity: muted ? "var(--silhouette-terminal-opacity)" : 1,
        display: "block",
      }}
    >
      {/* The open field: every playable square. */}
      <rect
        x={0}
        y={0}
        width={cols}
        height={rows}
        fill="var(--silhouette-open)"
      />
      {/* The black squares. */}
      {blocks.map((b) => (
        <rect
          key={`${b.x}-${b.y}`}
          x={b.x}
          y={b.y}
          width={1}
          height={1}
          fill="var(--silhouette-block)"
        />
      ))}
      {/* Hairline lattice: a whisper of the grid, a texture over the open squares that never
          competes with the pattern. Scaled to a fraction of a cell so it stays a hairline at any
          card size. */}
      <g
        stroke="var(--silhouette-line)"
        strokeWidth={0.04}
        shapeRendering="crispEdges"
      >
        {Array.from({ length: cols - 1 }, (_, i) => (
          <line key={`v${i}`} x1={i + 1} y1={0} x2={i + 1} y2={rows} />
        ))}
        {Array.from({ length: rows - 1 }, (_, i) => (
          <line key={`h${i}`} x1={0} y1={i + 1} x2={cols} y2={i + 1} />
        ))}
      </g>
      {framed && (
        <rect
          x={0}
          y={0}
          width={cols}
          height={rows}
          fill="none"
          stroke="var(--silhouette-frame)"
          strokeWidth={0.08}
        />
      )}
    </svg>
  );
}
