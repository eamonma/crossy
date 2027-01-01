// What a show has on the board, one thing at a time, in the room's own letters and colors (vectors/stage/README.md,
// "What is painted, in order"). Everything is in squares from the grid's corner but for what stands in a square at
// rest, which is in that square's own 36 units, where the board draws it (ui/CrosswordGrid.tsx).
import type { PropShape } from "@crossy/protocol/stage";
import type {
  Face,
  PaintedDark,
  PaintedLetter,
  PaintedProp,
  PaintedSquare,
  Pose,
} from "@crossy/stage";
import { PLACE } from "../../grid/corners";
import { SHADE_ALPHA } from "../../grid/parts/ShadedCircle";
import { CAP_HEIGHT, rebusFace } from "../../grid/parts/rebusFace";
import { UNIT } from "../../grid/units";
import type { Paint } from "../drawn/paint";

/** The board's own, as it is painted where it stands. */
export interface StageColors {
  readonly light: "day" | "night";
  readonly square: string;
  readonly block: string;
  readonly letter: string;
  readonly line: string;
  readonly frame: string;
  readonly number: string;
  readonly circle: string;
  /** The family the board's letters are set in. */
  readonly family: string;
}

/** From squares to a canvas: where the grid's corner is, and points to a square. */
export interface Lie {
  readonly x: number;
  readonly y: number;
  readonly unit: number;
}

/** What is printed on a square whoever stands on it. */
export interface Printed {
  readonly number: number | undefined;
  /** How much of the number is seen. */
  readonly counts: number;
  readonly circle: boolean;
  readonly shaded: boolean;
}

const HALF = UNIT / 2;
const LINE = 0.6;
const FRAME = 2;
/* eslint-disable shadcn/no-raw-colors -- a show's own colors, alike in every palette (vectors/stage/README.md) */
const EYE = "#f1ede2";
const PUPIL = "#141317";
const RIM = "#9a9dc0";
const SHADE = "#000";
const NIGHT = "11 13 26";
/* eslint-enable shadcn/no-raw-colors */
const DARKEST = 0.84;

/** The faces that letters are cut out of a magazine in, as a canvas names them. Each is one that Crossy has. */
export const FACES: Readonly<Record<Face, string>> = {
  serif: `500 24px "Newsreader", Georgia, serif`,
  tall: `400 24px "Anton", Impact, sans-serif`,
  typed: `500 24px "Geist Mono", "Courier New", monospace`,
  heavy: `400 24px "Bowlby One", "Arial Black", sans-serif`,
  italic: `italic 500 24px "Newsreader", Georgia, serif`,
  plain: `600 24px "Schibsted Grotesk", Arial, sans-serif`,
};

const clamp = (value: number): number => Math.min(1, Math.max(0, value));

/** To where a thing is, in units of `1 / per` of a square. */
function stand(
  paint: Paint,
  { x, y, unit }: Lie,
  at: Pose,
  per: number,
  see: number,
): void {
  const angle = (at.turn * Math.PI) / 180;
  const scale = (unit * at.size) / per;
  const [cos, sin] = [Math.cos(angle) * scale, Math.sin(angle) * scale];
  paint.setTransform(cos, sin, -sin, cos, x + at.x * unit, y + at.y * unit);
  paint.globalAlpha = see;
}

/** A square as the board has it, and nobody on it. */
export function paintBare(
  paint: Paint,
  { x, y, unit }: Lie,
  { cols, rows }: { readonly cols: number; readonly rows: number },
  cell: number,
  paper: string,
  { number, counts, circle, shaded }: Printed,
  colors: StageColors,
): void {
  const [col, row] = [cell % cols, Math.floor(cell / cols)];
  const scale = unit / UNIT;
  paint.setTransform(scale, 0, 0, scale, x + col * unit, y + row * unit);
  paint.globalAlpha = 1;
  paint.fillStyle = paper;
  paint.fillRect(0, 0, UNIT, UNIT);
  paint.strokeStyle = colors.line;
  paint.lineWidth = LINE;
  paint.beginPath();
  paint.rect(0, 0, UNIT, UNIT);
  paint.stroke();
  if (circle || shaded) {
    paint.beginPath();
    paint.arc(HALF, HALF, UNIT / 2.1, 0, 2 * Math.PI);
    if (shaded) {
      paint.globalAlpha = SHADE_ALPHA;
      paint.fillStyle = colors.number;
      paint.fill();
      paint.globalAlpha = 1;
    }
    if (circle) {
      paint.strokeStyle = colors.circle;
      paint.lineWidth = 0.8;
      paint.stroke();
    }
  }
  if (number !== undefined) {
    const { x: left, y: foot, size, weight } = PLACE.number;
    paint.font = `${weight} ${size}px ${colors.family}`;
    paint.textAlign = "left";
    paint.fillStyle = colors.number;
    paint.globalAlpha = counts;
    paint.fillText(String(number), left, foot);
    paint.globalAlpha = 1;
  }
  // The board's frame stands over its squares.
  paint.fillStyle = colors.frame;
  if (row === 0) paint.fillRect(0, 0, UNIT, FRAME);
  if (row === rows - 1) paint.fillRect(0, UNIT - FRAME, UNIT, FRAME);
  if (col === 0) paint.fillRect(0, 0, FRAME, UNIT);
  if (col === cols - 1) paint.fillRect(UNIT - FRAME, 0, FRAME, UNIT);
}

/**
 * How far a letter is from how it stands at rest, 0 to 1. On the board it stands low in its square, clear of the
 * number, and one that turns or grows has to do so about its own middle.
 */
export const awayOf = (
  { x, y, turn, size }: Pose,
  home: readonly [x: number, y: number],
): number =>
  clamp(
    Math.max(
      Math.hypot(x - home[0], y - home[1]) / 0.6,
      Math.abs(size - 1) / 0.25,
      Math.abs(turn) / 20,
    ),
  );

/** `hand` is its path where it was written by hand (grid/hands.tsx). */
export function paintLetter(
  paint: Paint,
  lie: Lie,
  { at, see, ink, paper }: PaintedLetter,
  value: string,
  away: number,
  colors: StageColors,
  hand?: string,
): void {
  stand(paint, lie, at, UNIT, see);
  const low = paper === null ? LOW * (1 - away) : 0;
  if (paper !== null) {
    const scrap = (dx: number, dy: number): void => {
      paint.beginPath();
      paper.corners.forEach(([x, y], i) =>
        paint[i === 0 ? "moveTo" : "lineTo"](x * UNIT + dx, y * UNIT + dy),
      );
      paint.closePath();
    };
    // It lies on the board and does not belong to it.
    paint.fillStyle = SHADE;
    paint.globalAlpha = 0.22 * see;
    scrap(0.9, 1.6);
    paint.fill();
    paint.globalAlpha = see;
    paint.fillStyle = paper.color;
    scrap(0, 0);
    paint.fill();
  }
  paint.fillStyle = ink[colors.light] ?? colors.letter;
  // As it was written, until it is cut out of a magazine.
  if (hand !== undefined && paper === null) {
    paint.translate(-HALF, -HALF);
    paint.fill(new Path2D(hand));
    return;
  }
  const face = rebusFace(value);
  paint.font =
    paper === null
      ? `400 ${face.size}px ${colors.family}`
      : FACES[paper.face].replace("24px", `${face.size}px`);
  paint.textAlign = "center";
  if ("letterSpacing" in paint) paint.letterSpacing = `${face.tracking}px`;
  face.lines.forEach((line, i) =>
    paint.fillText(line, 0, face.baselines[i]! - MIDDLE + low),
  );
  if ("letterSpacing" in paint) paint.letterSpacing = "0px";
}
/** Where the middle of a letter at rest is, from the top of its square, and how far that is under the square's. */
const MIDDLE = 32 - (24 * CAP_HEIGHT) / 2;
const LOW = MIDDLE - HALF;

/** A black square, in squares. One that is only itself is as the board has it. */
export function paintSquare(
  paint: Paint,
  lie: Lie,
  { at, see, color, round, eyes }: PaintedSquare,
  colors: StageColors,
): void {
  const up = round / ROUNDEST;
  const body = (): void => {
    paint.beginPath();
    if (round > 0) paint.roundRect(-0.5, -0.5, 1, 1, round);
    else paint.rect(-0.5, -0.5, 1, 1);
  };
  if (up > 0) {
    stand(paint, lie, at, 1, 0.3 * up * see);
    paint.translate(0.04, 0.08);
    body();
    paint.fillStyle = SHADE;
    paint.fill();
  }
  stand(paint, lie, at, 1, see);
  body();
  paint.fillStyle = color ?? colors.block;
  paint.fill();
  if (eyes === null) return;
  paint.lineWidth = 0.03;
  paint.strokeStyle = RIM;
  paint.globalAlpha = 0.7 * up * see;
  paint.stroke();
  paint.globalAlpha = see;
  for (const dx of [-0.22, 0.22]) {
    paint.save();
    paint.translate(dx, -0.05);
    paint.scale(eyes.wide, Math.max(0.01, eyes.open));
    paint.beginPath();
    paint.arc(0, 0, 0.2, 0, 2 * Math.PI);
    paint.fillStyle = EYE;
    paint.fill();
    paint.beginPath();
    paint.arc(
      eyes.look[0] * 0.085,
      eyes.look[1] * 0.085,
      0.105,
      0,
      2 * Math.PI,
    );
    paint.fillStyle = PUPIL;
    paint.fill();
    paint.restore();
  }
}
const ROUNDEST = 0.2;

const paths = new WeakMap<PropShape, Path2D>();
function pathOf(shape: PropShape): Path2D {
  let path = paths.get(shape);
  if (path === undefined) paths.set(shape, (path = new Path2D(shape.path)));
  return path;
}
export function paintProp(
  paint: Paint,
  lie: Lie,
  { at, see, shapes }: PaintedProp,
): void {
  stand(paint, lie, at, 1, see);
  paint.lineCap = paint.lineJoin = "round";
  for (const shape of shapes)
    if (shape.line === undefined) {
      paint.fillStyle = shape.color;
      paint.fill(pathOf(shape));
    } else {
      paint.strokeStyle = shape.color;
      paint.lineWidth = shape.line;
      paint.stroke(pathOf(shape));
    }
}

/** Over the whole board, with a round hole where a torch shines. */
export function paintDark(
  paint: Paint,
  { x, y, unit }: Lie,
  { cols, rows }: { readonly cols: number; readonly rows: number },
  { see, torch }: PaintedDark,
): void {
  paint.setTransform(unit, 0, 0, unit, x, y);
  paint.globalAlpha = 1;
  const most = DARKEST * see;
  if (torch === null) paint.fillStyle = `rgb(${NIGHT} / ${most})`;
  else {
    const hole = paint.createRadialGradient(
      torch.x,
      torch.y,
      0,
      torch.x,
      torch.y,
      torch.wide,
    );
    hole.addColorStop(0.7, `rgb(${NIGHT} / 0)`);
    hole.addColorStop(1, `rgb(${NIGHT} / ${most})`);
    paint.fillStyle = hole;
  }
  paint.fillRect(-0.05, -0.05, cols + 0.1, rows + 0.1);
}
