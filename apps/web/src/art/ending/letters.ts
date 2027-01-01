// The room's own letters, where a strip does something to them (PROTOCOL.md section 12, "A strip of boards"): the
// ones that shine and the ones that leave. They are drawn here, over the board's other letters, and the board hides
// its own of the same squares.
//
//   shine   the square is lit from behind, as paper over a lamp, and the letter stands in the middle of it. The light
//           falls on the squares round it, and farther when the board is dark.
//   leave   the letter sinks into its square.
import type { Moment, SquareAt } from "@crossy/boards";
import type { Hands } from "../../grid/hands";
import { rebusFace } from "../../grid/parts/rebusFace";
import { UNIT } from "../../grid/units";
import { css } from "../drawn/board";
import type { Ground } from "../ground";
import type { Paint } from "../drawn/paint";

export interface Board {
  readonly cols: number;
  readonly letters: ReadonlyMap<number, string>;
  /** Those of them that were written by hand. */
  readonly hands: Hands;
  /** The canvas: where the grid's corner is, and points to a square. */
  readonly box: {
    readonly x: number;
    readonly y: number;
    readonly unit: number;
  };
  /** The family the board's letters are set in. */
  readonly family: string;
}

/** How much is left of the lines, the numbers and the letters in the dark. */
export const inDark = (dark: number): number => 1 - 0.78 * dark;

const MIDDLE = UNIT / 2;
/** From where a letter stands, under its number, to the middle of its square. */
const TO_MIDDLE = -5.6;
/* eslint-disable shadcn/no-raw-colors -- light painted on a canvas, alike in every palette by day and by night */
/** The lamp, by day and by night alike: paper where it is brightest, and the gold of the brand at its edge. */
const LAMP = { heart: "#fff3cf", paper: "#ffdc8c", edge: "#f2ac45" };
const LAMP_INK = "#2a1c04";
/* eslint-enable shadcn/no-raw-colors */

/** In one square's own units, 36 a side, its corner at 0. */
function inSquare(
  paint: Paint,
  { cols, box: { x, y, unit } }: Board,
  cell: number,
): void {
  const scale = unit / UNIT;
  const left = x + (cell % cols) * unit;
  const top = y + Math.floor(cell / cols) * unit;
  paint.setTransform(scale, 0, 0, scale, left, top);
}

function write(
  paint: Paint,
  { family, letters, hands }: Board,
  cell: number,
  ink: string,
  weight: number,
): void {
  const value = letters.get(cell);
  if (value === undefined || value === "") return;
  paint.fillStyle = ink;
  const hand = hands.get(cell);
  if (hand !== undefined) return paint.fill(new Path2D(hand.path));
  const face = rebusFace(value, {});
  paint.font = `${weight} ${face.size}px ${family}`;
  paint.textAlign = "center";
  if ("letterSpacing" in paint) paint.letterSpacing = `${face.tracking}px`;
  face.lines.forEach((line, i) =>
    paint.fillText(line, face.x, face.baselines[i]!),
  );
}

/** Under the lines: the light that falls round a letter that shines. */
export function paintLight(
  paint: Paint,
  board: Board,
  { lit, dark }: Pick<Moment, "lit" | "dark">,
): void {
  if (lit.length === 0) return;
  paint.save();
  const far = UNIT * (1.5 + 0.9 * dark);
  for (const [cell, p] of lit) {
    inSquare(paint, board, cell);
    const see = p * (0.34 + 0.3 * dark);
    const light = paint.createRadialGradient(
      MIDDLE,
      MIDDLE,
      UNIT * 0.3,
      MIDDLE,
      MIDDLE,
      far,
    );
    light.addColorStop(0, css([255, 176, 72], see));
    light.addColorStop(0.45, css([255, 158, 60], see * 0.3));
    light.addColorStop(1, css([255, 158, 60], 0));
    paint.fillStyle = light;
    paint.fillRect(MIDDLE - far, MIDDLE - far, 2 * far, 2 * far);
  }
  paint.restore();
}

/** Over the board's letters. One that shines is there, whatever else is said of it. */
export function paintLetters(
  paint: Paint,
  board: Board,
  { gone, lit, dark }: Pick<Moment, "gone" | "lit" | "dark">,
  { letter }: Ground,
): void {
  const shines = new Set(lit.map(([cell]) => cell));
  const ink = css(letter);
  const seen = inDark(dark);
  paint.save();
  for (const one of gone)
    if (!shines.has(one[0])) leaving(paint, board, one, ink, seen);
  for (const one of lit) shining(paint, board, one, ink, seen);
  paint.restore();
}

function leaving(
  paint: Paint,
  board: Board,
  [cell, p]: SquareAt,
  ink: string,
  seen: number,
): void {
  if (p >= 1) return;
  inSquare(paint, board, cell);
  paint.globalAlpha = seen * (1 - p * p);
  const size = 1 - 0.8 * p;
  paint.translate(MIDDLE, MIDDLE + 3 * p);
  // Each turns a little as it goes, and no two that touch turn alike.
  paint.rotate(((cell % 2 === 0 ? 1 : -1) * p) / 2);
  paint.scale(size, size);
  paint.translate(-MIDDLE, -MIDDLE);
  write(paint, board, cell, ink, 400);
}

function shining(
  paint: Paint,
  board: Board,
  [cell, p]: SquareAt,
  ink: string,
  seen: number,
): void {
  inSquare(paint, board, cell);
  const lamp = paint.createRadialGradient(
    MIDDLE,
    MIDDLE,
    2,
    MIDDLE,
    MIDDLE,
    26,
  );
  lamp.addColorStop(0, LAMP.heart);
  lamp.addColorStop(0.5, LAMP.paper);
  lamp.addColorStop(1, LAMP.edge);
  const light = Math.min(1, 1.6 * p);
  if (light < 1) {
    paint.globalAlpha = seen;
    write(paint, board, cell, ink, 400);
  }
  paint.globalAlpha = light;
  paint.fillStyle = lamp;
  // Inside the lines, which stay.
  paint.fillRect(0.3, 0.3, UNIT - 0.6, UNIT - 0.6);
  // Print stands low in its square, clear of the number. A hand is where it was written.
  if (!board.hands.has(cell)) paint.translate(0, TO_MIDDLE * p);
  write(paint, board, cell, LAMP_INK, 500);
}
