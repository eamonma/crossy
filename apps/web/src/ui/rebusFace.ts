// How a square's letters sit at rest (design/solve/REBUS.md R20 to R24), in the board's own
// 36-unit square: a type ladder, not one shrink. One letter is today's glyph. Two to four stay on
// one line, a step smaller each. Five to ten break onto two lines, the longer on top, so ten
// letters stand about 9 units tall instead of a 5-unit thread. Pure, so the solve board, the TV's
// board and clue view, and the endgame's boards all read one answer.

/** The square's side, in its own units (CrosswordGrid's module). */
export const CELL = 36;

/** The width a line of letters may fill: the square less a 2-unit margin each side. */
export const INK_WIDTH = 32;

/** The width when a friend's puck stands in the square's bottom-right corner: from 2 to 25, clear
 * of the puck, which begins at 25. */
export const NARROW_INK_WIDTH = 23;

/** A capital's average advance, in ems, for the board's sans (Schibsted Grotesk, SF Pro, Roboto
 * all sit near 0.62 to 0.66): the fit's measure, taken at the wide end so nothing touches. */
export const CAP_ADVANCE = 0.66;

/** A capital's height, in ems. */
export const CAP_HEIGHT = 0.7;

/** The single glyph's size and baseline (SP6, DESIGN.md section 10). */
const GLYPH = 24;
const GLYPH_BASELINE = 32;

/** The visual centre of a single glyph, which every rung shares, so a square's letters never jump
 * up or down as an entry grows. */
const CENTRE_Y = GLYPH_BASELINE - (GLYPH * CAP_HEIGHT) / 2;

/** Lines' pitch, in ems: tight, since there are only ever two and both are capitals. */
const LINE_PITCH = 1.08;

/** The ladder: each length's size in units on the full width. One line to four, two from five. */
const LADDER: readonly number[] = [
  0, 24, 17, 14, 11.5, 11, 11, 10, 10, 9.2, 9.2,
];

export interface RebusFace {
  /** The lines, top to bottom; empty for an empty value. */
  readonly lines: readonly string[];
  /** The type size, in square units. */
  readonly size: number;
  /** Each line's baseline, in square units from the square's top. */
  readonly baselines: readonly number[];
  /** The lines' centre, in square units from the square's left. */
  readonly x: number;
}

/** Split a value onto the lines its length calls for: two from five letters, the longer on top. */
function split(value: string): string[] {
  if (value.length <= 4) return [value];
  const top = Math.ceil(value.length / 2);
  return [value.slice(0, top), value.slice(top)];
}

/**
 * The face of a square holding `value`. `narrow` when a friend's puck stands in the corner: the
 * lines fit the narrower width and centre on it. A single letter keeps its size either way, since
 * its step clear of the puck is the board's (CrosswordGrid's LETTER_SHIFT).
 */
export function rebusFace(
  value: string,
  { narrow = false }: { narrow?: boolean } = {},
): RebusFace {
  const n = Math.min(value.length, LADDER.length - 1);
  if (n === 0) return { lines: [], size: 0, baselines: [], x: CELL / 2 };
  if (n === 1)
    return {
      lines: [value],
      size: GLYPH,
      baselines: [GLYPH_BASELINE],
      x: CELL / 2,
    };
  const lines = split(value);
  const width = narrow ? NARROW_INK_WIDTH : INK_WIDTH;
  const longest = Math.max(...lines.map((l) => l.length));
  const size = Math.min(LADDER[n]!, width / (longest * CAP_ADVANCE));
  const cap = size * CAP_HEIGHT;
  const pitch = size * LINE_PITCH;
  // Centre the block of lines on the glyph's centre: one line's cap middle, or two lines' shared
  // middle half a pitch either side.
  const firstMiddle = CENTRE_Y - ((lines.length - 1) * pitch) / 2;
  const baselines = lines.map((_, i) => firstMiddle + i * pitch + cap / 2);
  const x = narrow ? 2 + NARROW_INK_WIDTH / 2 : CELL / 2;
  return { lines, size, baselines, x };
}

const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * Paint `value` into an SVG <text> imperatively, for boards that update their squares outside
 * React (the endgame's replay board): the size, and one tspan per line at its baseline. `left` and
 * `top` are the square's corner in the board's units.
 */
export function paintRebus(
  text: SVGTextElement,
  value: string,
  left: number,
  top: number,
): void {
  const face = rebusFace(value);
  text.replaceChildren();
  if (face.lines.length === 0) return;
  text.setAttribute("font-size", String(face.size));
  text.setAttribute("x", String(left + face.x));
  text.setAttribute("y", String(top + face.baselines[0]!));
  face.lines.forEach((line, i) => {
    const span = text.ownerDocument.createElementNS(SVG_NS, "tspan");
    span.setAttribute("x", String(left + face.x));
    span.setAttribute("y", String(top + face.baselines[i]!));
    span.textContent = line;
    text.append(span);
  });
}

/**
 * A value's size against a single letter's, for squares drawn in HTML at their own scale (the TV's
 * clue view and word page, the endgame's word view): they multiply their single letter's size by
 * this and break the lines `rebusFace` gives (R24).
 */
export function rebusScale(value: string): number {
  return value.length <= 1 ? 1 : rebusFace(value).size / GLYPH;
}
