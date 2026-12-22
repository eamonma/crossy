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

/** Each character's advance in ems, Schibsted Grotesk's own: at 400, where the SVG and HTML squares
 * draw, and at 500 to 600, where the kiln does. A line takes its rung's size, or less when its own
 * letters are wide (MOON, WWWW), so it always fits (R21). Rounded up; rebusFace.test.ts checks them
 * against the shipped font. */
export const ADVANCES: Readonly<Record<string, readonly [number, number]>> = {
  A: [0.701, 0.724],
  B: [0.645, 0.667],
  C: [0.704, 0.712],
  D: [0.697, 0.722],
  E: [0.586, 0.598],
  F: [0.561, 0.576],
  G: [0.718, 0.726],
  H: [0.72, 0.741],
  I: [0.354, 0.399],
  J: [0.537, 0.569],
  K: [0.66, 0.701],
  L: [0.546, 0.566],
  M: [0.869, 0.91],
  N: [0.729, 0.753],
  O: [0.77, 0.77],
  P: [0.615, 0.65],
  Q: [0.77, 0.77],
  R: [0.633, 0.668],
  S: [0.613, 0.635],
  T: [0.644, 0.672],
  U: [0.673, 0.701],
  V: [0.679, 0.701],
  W: [0.935, 0.98],
  X: [0.653, 0.704],
  Y: [0.624, 0.646],
  Z: [0.596, 0.62],
  0: [0.612, 0.625],
  1: [0.344, 0.381],
  2: [0.573, 0.588],
  3: [0.576, 0.593],
  4: [0.585, 0.611],
  5: [0.581, 0.603],
  6: [0.595, 0.608],
  7: [0.531, 0.554],
  8: [0.58, 0.6],
  9: [0.594, 0.608],
};

/** The advance of a character outside the table, at the table's wide end. */
const FALLBACK_ADVANCE = 0.98;

/** The air between small capitals, in ems (R20); a single letter takes none. */
const TRACKING = 0.03;

/** The font's kerning opens a doubled letter by about this, in ems (WW, AA, OO). What it opens other
 * pairs by is less than the bare edge its outer letters' advances already count. */
const DOUBLED = 0.03;

/** An average capital's advance, in ems. It sets the narrow width's rungs, so values beside a
 * friend's puck step down by length as they do on the ladder, wide letters or not. */
const AVERAGE_ADVANCE = 0.66;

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
  /** The space between letters, in square units; 0 for a single letter. */
  readonly tracking: number;
}

/** A line's width in ems: its letters, and the tracking and kerning between them. */
function emsOf(line: string, weight: number): number {
  const at = weight <= 400 ? 0 : 1;
  let ems = (line.length - 1) * TRACKING;
  for (let i = 0; i < line.length; i++) {
    ems += ADVANCES[line[i]!]?.[at] ?? FALLBACK_ADVANCE;
    if (i > 0 && line[i] === line[i - 1]) ems += DOUBLED;
  }
  return ems;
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
 * its step clear of the puck is the board's (CrosswordGrid's LETTER_SHIFT). `weight` is the font
 * weight the board draws at.
 */
export function rebusFace(
  value: string,
  { narrow = false, weight = 400 }: { narrow?: boolean; weight?: number } = {},
): RebusFace {
  const n = Math.min(value.length, LADDER.length - 1);
  if (n === 0)
    return { lines: [], size: 0, baselines: [], x: CELL / 2, tracking: 0 };
  if (n === 1)
    return {
      lines: [value],
      size: GLYPH,
      baselines: [GLYPH_BASELINE],
      x: CELL / 2,
      tracking: 0,
    };
  const lines = split(value);
  const width = narrow ? NARROW_INK_WIDTH : INK_WIDTH;
  const longest = Math.max(...lines.map((l) => l.length));
  const rung = Math.min(LADDER[n]!, width / (longest * AVERAGE_ADVANCE));
  const widest = Math.max(...lines.map((l) => emsOf(l, weight)));
  const size = Math.min(rung, width / widest);
  const cap = size * CAP_HEIGHT;
  const pitch = size * LINE_PITCH;
  // Centre the block of lines on the glyph's centre: one line's cap middle, or two lines' shared
  // middle half a pitch either side.
  const firstMiddle = CENTRE_Y - ((lines.length - 1) * pitch) / 2;
  const baselines = lines.map((_, i) => firstMiddle + i * pitch + cap / 2);
  const x = narrow ? 2 + NARROW_INK_WIDTH / 2 : CELL / 2;
  return { lines, size, baselines, x, tracking: size * TRACKING };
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
  if (face.tracking > 0)
    text.setAttribute("letter-spacing", String(face.tracking));
  else text.removeAttribute("letter-spacing");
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

/**
 * The ladder in a square that sets its single letter its own way (the kiln's canvas): `single` is
 * that letter's size and baseline in any unit, and the answer is in the same one. A rebus stands
 * round the single letter's own centre, at its rung's share of its size (R20, R24).
 */
export function rebusAround(
  value: string,
  single: { readonly size: number; readonly baseline: number },
  weight = 400,
): Pick<RebusFace, "lines" | "size" | "baselines" | "tracking"> {
  const face = rebusFace(value, { weight });
  const scale = single.size / GLYPH;
  return {
    lines: face.lines,
    size: face.size * scale,
    baselines: face.baselines.map(
      (b) => single.baseline + (b - GLYPH_BASELINE) * scale,
    ),
    tracking: face.tracking * scale,
  };
}
