// A dressed board on canvases, at one moment (PROTOCOL.md section 12, "A strip of boards"). What it paints, from
// the lowest up: the bare squares, the things, what the letters need between them and the things, the dark, and
// the things that lie over it. What lies over the letters is painted by itself (`over`), since lines, numbers and
// letters are the page's own and stand between the two.
import { squareAt } from "@crossy/boards";
import type { Moment, ThingAt } from "@crossy/boards";
import type { On, Over } from "@crossy/protocol/boards";
import type { Puzzle } from "../../domain/types";
import type { Ground } from "../ground";
import { contrast } from "../veil";
import type { Rgb } from "../veil";
import { Ink, sheetOf } from "./ink";
import type { Body, Region } from "./ink";
import type { Paint } from "./paint";

export type Squares = Pick<Puzzle, "cols" | "rows" | "blocks">;

/** A thing of a board: what it is drawn by, and where it may be seen. */
export type Thing = Body & {
  readonly id: string;
  readonly on?: On | undefined;
  readonly over?: Over | undefined;
};

/** How far anything passes the grid on each side, in squares. */
export type Past = readonly [
  top: number,
  right: number,
  bottom: number,
  left: number,
];
export const NOT_PAST: Past = [0, 0, 0, 0];

const BLACK: Rgb = [0, 0, 0];
/** A drawing has colors for a board whose letters are lighter than its squares. */
export const isNight = ({ square, letter }: Ground): boolean =>
  contrast(letter, BLACK) > contrast(square, BLACK);

export const css = ([r, g, b]: Rgb, see = 1): string =>
  `rgb(${r} ${g} ${b} / ${see})`;

/** The board's own night, over all of it: not black, so that what is in the dark is still there. */
const DARK: Rgb = [13, 12, 24];
const DARKEST = 0.93;

type Seen = Pick<Moment, "things" | "dark">;

export class BoardPainter {
  /** Points of the canvas to a square. */
  private unit = 0;
  private w = 0;
  private h = 0;
  private x = 0;
  private y = 0;
  private readonly inks = new Map<string, Ink>();
  private readonly masks = new Map<On, HTMLCanvasElement>();

  constructor(
    private readonly squares: Squares,
    private readonly things: readonly Thing[],
  ) {}

  /** What is kept is for one size. Says whether that changed. */
  size(unit: number, [top, right, bottom, left]: Past): boolean {
    const { cols, rows } = this.squares;
    const x = Math.ceil(left * unit);
    const y = Math.ceil(top * unit);
    const w = x + Math.round(cols * unit) + Math.ceil(right * unit);
    const h = y + Math.round(rows * unit) + Math.ceil(bottom * unit);
    if (
      unit === this.unit &&
      w === this.w &&
      h === this.h &&
      x === this.x &&
      y === this.y
    )
      return false;
    Object.assign(this, { unit, w, h, x, y });
    this.inks.clear();
    this.masks.clear();
    return true;
  }
  /** The canvas, and where the grid's corner is on it, in points. */
  get box(): { w: number; h: number; x: number; y: number; unit: number } {
    const { w, h, x, y, unit } = this;
    return { w, h, x, y, unit };
  }

  /** All that is under the lines and the letters. `veil` is how much of each open square's own color the letters
   * need over what is under them. */
  under(
    paint: Paint,
    { things, dark }: Seen,
    ground: Ground,
    veil: ArrayLike<number> | null,
  ): void {
    paint.clearRect(0, 0, this.w, this.h);
    this.ground(paint, ground);
    this.lay(paint, things, ground, undefined);
    if (veil !== null && dark < 1) this.veil(paint, ground, veil, 1 - dark);
    if (dark > 0) {
      // Only where something is: what is past the grid goes dark with the rest.
      paint.globalCompositeOperation = "source-atop";
      paint.fillStyle = css(DARK, DARKEST * dark);
      paint.fillRect(0, 0, this.w, this.h);
      paint.globalCompositeOperation = "source-over";
    }
    this.lay(paint, things, ground, "dark");
  }

  /** What lies over the letters. */
  over(paint: Paint, { things }: Seen, ground: Ground): void {
    paint.clearRect(0, 0, this.w, this.h);
    this.lay(paint, things, ground, "letters");
  }

  /** What is past the grid, fainter: for a board that is at its place and has no room for it. */
  fadePast(paint: Paint, see: number): void {
    if (see >= 1) return;
    const { x, y, w, h } = this;
    const [right, foot] = [
      this.across(this.squares.cols),
      this.down(this.squares.rows),
    ];
    paint.globalCompositeOperation = "destination-out";
    paint.globalAlpha = 1 - Math.max(0, see);
    paint.fillRect(0, 0, w, y);
    paint.fillRect(0, foot, w, h - foot);
    paint.fillRect(0, y, x, foot - y);
    paint.fillRect(right, y, w - right, foot - y);
    paint.globalAlpha = 1;
    paint.globalCompositeOperation = "source-over";
  }

  /** The things of a board and nothing else, for whoever measures them. */
  bare(paint: Paint, { things }: Seen, ground: Ground): void {
    this.ground(paint, ground);
    this.lay(paint, things, ground, undefined);
  }

  /** An edge between two squares, on a whole point, so that two that touch leave no line. */
  private across(column: number): number {
    return this.x + Math.round(column * this.unit);
  }
  private down(row: number): number {
    return this.y + Math.round(row * this.unit);
  }
  private trace(paint: Paint, on: On): void {
    const { cols, rows, blocks } = this.squares;
    paint.beginPath();
    for (let cell = 0; cell < cols * rows; cell += 1) {
      if (blocks.has(cell) !== (on === "black")) continue;
      const [column, row] = [cell % cols, Math.floor(cell / cols)];
      const [x, y] = [this.across(column), this.down(row)];
      paint.rect(x, y, this.across(column + 1) - x, this.down(row + 1) - y);
    }
  }
  private ground(paint: Paint, { square, block }: Ground): void {
    for (const on of ["open", "black"] as const) {
      this.trace(paint, on);
      paint.fillStyle = css(on === "open" ? square : block);
      paint.fill();
    }
  }
  private veil(
    paint: Paint,
    { square }: Ground,
    veil: ArrayLike<number>,
    share: number,
  ): void {
    const { cols, rows } = this.squares;
    paint.fillStyle = css(square);
    for (let cell = 0; cell < cols * rows; cell += 1) {
      const much = veil[cell]! * share;
      if (much <= 0) continue;
      const [column, row] = [cell % cols, Math.floor(cell / cols)];
      const [x, y] = [this.across(column), this.down(row)];
      paint.globalAlpha = Math.min(1, much);
      paint.fillRect(x, y, this.across(column + 1) - x, this.down(row + 1) - y);
    }
    paint.globalAlpha = 1;
  }

  private lay(
    paint: Paint,
    all: readonly ThingAt[],
    ground: Ground,
    over: Over | undefined,
  ): void {
    for (const thing of this.things) {
      if (thing.over !== over) continue;
      const at = all.find(({ id }) => id === thing.id);
      if (at !== undefined) this.thing(paint, thing, at, ground);
    }
  }

  private thing(paint: Paint, thing: Thing, at: ThingAt, ground: Ground): void {
    const colors =
      (isNight(ground) ? at.colors?.night : at.colors?.day) ?? NO_COLORS;
    const region = this.regionOf(at);
    if (region === null) return;
    const ink = this.inkOf(thing, at, region);
    const opens = at.way !== "once" && at.shown < 1;
    const solid =
      at.strength *
      (opens ? 1 : squareAt(this.squares, 0, 0, "once", at.shown));
    if (solid <= 0) return;
    if (solid >= 1 && !opens) return ink.draw(paint, at, colors);
    const whole = ink.asOne(at, colors);
    paint.globalAlpha = Math.min(1, solid);
    if (opens) this.opening(paint, whole, region, at);
    else paint.drawImage(whole, region.x, region.y);
    paint.globalAlpha = 1;
  }

  /** What comes over the squares: each is a window on it, open from its middle. */
  private opening(
    paint: Paint,
    whole: HTMLCanvasElement,
    region: Region,
    { way, shown }: ThingAt,
  ): void {
    const first = Math.floor((region.x - this.x) / this.unit);
    const last = Math.ceil((region.x + region.w - this.x) / this.unit);
    const top = Math.floor((region.y - this.y) / this.unit);
    const foot = Math.ceil((region.y + region.h - this.y) / this.unit);
    for (let row = top; row < foot; row += 1)
      for (let column = first; column < last; column += 1) {
        const s = squareAt(this.squares, column, row, way, shown);
        if (s <= 0) continue;
        const [x0, x1] = [this.across(column), this.across(column + 1)];
        const [y0, y1] = [this.down(row), this.down(row + 1)];
        const [dx, dy] = [((1 - s) * (x1 - x0)) / 2, ((1 - s) * (y1 - y0)) / 2];
        const x = Math.max(region.x, Math.round(x0 + dx));
        const y = Math.max(region.y, Math.round(y0 + dy));
        const w = Math.min(region.x + region.w, Math.round(x1 - dx)) - x;
        const h = Math.min(region.y + region.h, Math.round(y1 - dy)) - y;
        if (w > 0 && h > 0)
          paint.drawImage(whole, x - region.x, y - region.y, w, h, x, y, w, h);
      }
  }

  /** The part of the canvas that a thing is on. */
  private regionOf({ frame }: ThingAt): Region | null {
    const x = Math.max(0, Math.floor(this.x + frame.x * this.unit));
    const y = Math.max(0, Math.floor(this.y + frame.y * this.unit));
    const right = Math.min(
      this.w,
      Math.ceil(this.x + (frame.x + frame.w) * this.unit),
    );
    const foot = Math.min(
      this.h,
      Math.ceil(this.y + (frame.y + frame.h) * this.unit),
    );
    return right > x && foot > y ? { x, y, w: right - x, h: foot - y } : null;
  }

  private inkOf(thing: Thing, { frame }: ThingAt, region: Region): Ink {
    // One that moves over the board or grows is another picture at each step.
    const key = `${thing.id} ${frame.x} ${frame.y} ${frame.w} ${frame.h}`;
    const found = this.inks.get(key);
    if (found !== undefined) return found;
    for (const old of this.inks.keys())
      if (old.startsWith(`${thing.id} `)) this.inks.delete(old);
    const { unit } = this;
    const corner = { x: this.x + frame.x * unit, y: this.y + frame.y * unit };
    const [bx, by, bw, bh] = thing.drawing?.box ?? [0, 0, 1, 1];
    const across = (frame.w * unit) / bw;
    const down = (frame.h * unit) / bh;
    const lie = {
      x: corner.x - bx * across,
      y: corner.y - by * down,
      across,
      down,
    };
    const { on } = thing;
    const ink = new Ink(
      thing,
      region,
      lie,
      on === undefined
        ? null
        : (sheet) => {
            sheet.globalCompositeOperation = "destination-in";
            sheet.drawImage(this.maskOf(on), -region.x, -region.y);
            sheet.globalCompositeOperation = "source-over";
          },
    );
    this.inks.set(key, ink);
    return ink;
  }
  private maskOf(on: On): HTMLCanvasElement {
    const found = this.masks.get(on);
    if (found !== undefined) return found;
    const mask = sheetOf(this.w, this.h);
    const paint = mask.getContext("2d")!;
    this.trace(paint, on);
    paint.fill();
    this.masks.set(on, mask);
    return mask;
  }
}
const NO_COLORS: readonly string[] = [];
