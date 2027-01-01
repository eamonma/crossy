// How much of a drawing each open square holds back, so that its letter can be read at every moment (PROTOCOL.md
// section 12, "Letters win"). A picture gets one veil for the whole grid, since a photograph in patches looks
// broken. A drawing is flat colors with edges, and most of it is fine as it is: so each square is measured by
// itself, on a small copy of the board, and only the ones that need it hold anything back.
//
// While a strip plays, something may cross a square in a tenth of a second. So the board is measured a little
// ahead of what is on the screen, and a square begins to hold back before anything reaches it, slowly enough not
// to be seen, and lets go as slowly. Nothing here looks at the clock: whoever plays says how far ahead to look.
import { momentAt } from "@crossy/boards";
import type { Moment } from "@crossy/boards";
import type { Strip } from "@crossy/protocol/boards";
import type { Ground } from "../ground";
import { needOf } from "../veil";
import type { Rgb } from "../veil";
import { BoardPainter, NOT_PAST, isNight } from "./board";
import type { Squares, Thing } from "./board";
import { comesUnder, everUnder, isOnGrid, underneath } from "./calm";
import { sheetOf } from "./ink";

/** Points measured across a square. The ones at its edge are left out: they hold its line. */
const POINTS = 8;
/** Of the points of one square, as many as this may be worse than what it holds back for: a speck hides nothing. */
const SPECKS = 1;

/** What a square needs for one color under its letter, 0 to 1. */
export type Need = (under: Rgb) => number;

/** Near colors are one, so that each is worked out once. */
function remembering(need: Need): Need {
  const known = new Map<number, number>();
  return (colour) => {
    const [r, g, b] = colour;
    const key = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
    let found = known.get(key);
    if (found === undefined) known.set(key, (found = need(colour)));
    return found;
  };
}

/** What each square needs, from the points of a small copy of the board. */
export function needsOf(
  points: ArrayLike<number>,
  { cols, rows, blocks }: Squares,
  need: Need,
): Float32Array {
  const needs = new Float32Array(cols * rows);
  const line = cols * POINTS * 4;
  for (let cell = 0; cell < needs.length; cell += 1) {
    if (blocks.has(cell)) continue;
    const corner =
      Math.floor(cell / cols) * POINTS * line + (cell % cols) * POINTS * 4;
    const most = new Array<number>(SPECKS + 1).fill(0);
    for (let y = 1; y < POINTS - 1; y += 1)
      for (let x = 1; x < POINTS - 1; x += 1) {
        const at = corner + y * line + x * 4;
        const much = need([points[at]!, points[at + 1]!, points[at + 2]!]);
        if (much <= most[SPECKS]!) continue;
        most[SPECKS] = much;
        most.sort((a, b) => b - a);
      }
    needs[cell] = most[SPECKS]!;
  }
  return needs;
}

export class Measure {
  private readonly painter: BoardPainter;
  private readonly paint: CanvasRenderingContext2D;
  private readonly need: Need;
  private readonly any: boolean;
  private readonly size: readonly [number, number];

  constructor(
    private readonly squares: Squares,
    things: readonly Thing[],
    private readonly ground: Ground,
    need: Need = (under) => needOf(under, ground.square, ground.letter),
  ) {
    const under = things.filter(comesUnder);
    this.any = under.length > 0;
    this.painter = new BoardPainter(squares, under);
    this.painter.size(POINTS, NOT_PAST);
    this.size = [squares.cols * POINTS, squares.rows * POINTS];
    this.paint = sheetOf(...this.size).getContext("2d", {
      willReadFrequently: true,
    })!;
    this.need = remembering(need);
  }

  at(moment: Pick<Moment, "things" | "dark">): Float32Array {
    const { cols, rows } = this.squares;
    if (
      !this.any ||
      !moment.things.some(({ frame }) => isOnGrid(frame, this.squares))
    )
      return new Float32Array(cols * rows);
    this.painter.bare(this.paint, moment, this.ground);
    const { data } = this.paint.getImageData(0, 0, ...this.size);
    return needsOf(data, this.squares, this.need);
  }
}

/** How often a strip is measured, in ms. */
const EVERY = 100;
/** How long before and after it is needed a square holds back whole, and over how long it comes to that, in times
 * measured. */
const WHOLE = 3;
const EASED = 2;
/** How far ahead of the moment shown it has to have been measured. */
export const AHEAD_MS = EVERY * (WHOLE + EASED + 1);

/** What is held back at any moment of a strip, on this ground. */
export function holdOf(
  strip: Strip,
  things: readonly Thing[],
  squares: Squares,
  ground: Ground,
  length: number,
): {
  readonly at: (ms: number) => Float32Array;
  /** It is the same all the way. */
  readonly calm?: true;
} {
  const measure = new Measure(squares, things, ground);
  const calm = underneath(
    strip,
    things.filter((thing) => everUnder(thing, strip, squares)),
    isNight(ground) ? "night" : "day",
    (color) => needOf(color, ground.square, ground.letter) === 0,
  );
  if (calm === null) return new Hold(strip, squares, measure, length);
  const first = momentAt(strip, squares, 0);
  const all = [measure, new Measure(squares, calm, ground)].map((one) =>
    one.at(first),
  ) as [Float32Array, Float32Array];
  const held = all[0].map((much, cell) => Math.max(much, all[1][cell]!));
  return { at: () => held, calm: true };
}

/** The same where something crosses the squares that a letter cannot be read on. */
export class Hold {
  private readonly measured: Float32Array[] = [];
  private readonly eased = new Map<number, Float32Array>();
  private readonly last: number;

  constructor(
    private readonly strip: Strip,
    private readonly squares: Squares,
    private readonly measure: Pick<Measure, "at">,
    length: number,
  ) {
    this.last = Math.ceil(length / EVERY);
  }

  /** Measure the next, if the board at `ms` has to have been by now. False when nothing was left to do. */
  ahead(ms: number): boolean {
    const next = this.measured.length;
    if (next > this.last || next * EVERY > ms) return false;
    this.measured.push(
      this.measure.at(momentAt(this.strip, this.squares, next * EVERY)),
    );
    return true;
  }

  at(ms: number): Float32Array {
    while (this.ahead(ms + AHEAD_MS));
    const along = Math.min(this.last, Math.max(0, ms / EVERY));
    const i = Math.floor(along);
    const [a, b, t] = [this.easedAt(i), this.easedAt(i + 1), along - i];
    return a.map((value, cell) => value + (b[cell]! - value) * t);
  }

  /** The most of its neighbours, and then the middle of those: never less than it needs. */
  private easedAt(i: number): Float32Array {
    const found = this.eased.get(i);
    if (found !== undefined) return found;
    const cells = this.measured[0]!.length;
    const most = Array.from({ length: 2 * EASED + 1 }, (_, n) => {
      const of = new Float32Array(cells);
      for (let j = -WHOLE; j <= WHOLE; j += 1) {
        const at = Math.min(this.last, Math.max(0, i + n - EASED + j));
        const one = this.measured[at]!;
        for (let cell = 0; cell < cells; cell += 1)
          of[cell] = Math.max(of[cell]!, one[cell]!);
      }
      return of;
    });
    const eased = new Float32Array(cells);
    for (const one of most)
      for (let cell = 0; cell < cells; cell += 1)
        eased[cell]! += one[cell]! / most.length;
    this.eased.set(i, eased);
    return eased;
  }
}
