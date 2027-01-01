// One strip of boards on the canvases of one page, moment by moment (PROTOCOL.md section 12, "Playing one"). It is
// told when to draw and keeps what need not be drawn again. Where the board stands on the page is for StripBoard.
import { momentAt } from "@crossy/boards";
import type { Moment } from "@crossy/boards";
import { BoardPainter } from "../drawn/board";
import type { Past, Squares } from "../drawn/board";
import { fit } from "../drawn/fit";
import { Measure, holdOf } from "../drawn/hold";
import type { Ground } from "../ground";
import { inDark, paintLetters, paintLight } from "./letters";
import type { StripPlay } from "./stripPlay";

/** The board's own lines, numbers and letters stand between the first canvas and the second. */
export interface Sheets {
  readonly board: HTMLElement;
  readonly under: HTMLCanvasElement;
  readonly svg: SVGSVGElement;
  /** Where some letters shine or leave. */
  readonly letters: HTMLCanvasElement | null;
  /** Where something lies over the letters. */
  readonly over: HTMLCanvasElement | null;
}

/** What is past the grid comes up as the board makes room for it, and is gone before the board is back. */
const PAST_FROM_MS = 260;
const PAST_IN_MS = 620;
const PAST_OUT_MS = 380;
/** A frame that took this long was late, and after so many on end the device cannot keep up. */
const LATE_MS = 26;
const LATE_FRAMES = 5;
/** Then there are this many points along a side for each of the screen's, until all is at rest. */
const FEWER = 0.6;
/** A moment after the first, by which whatever moves has moved. */
const SOON_MS = 50;

export class StripPainter {
  private readonly painter: BoardPainter;
  private readonly hold: ReturnType<typeof holdOf>;
  private readonly measure: Measure;
  private readonly family: string;
  /** The board's own letters that are out of sight, by square: this draws them. */
  private readonly hidden = new Map<number, SVGElement>();
  /** What was drawn last, so that a board that is held is drawn once. */
  private drawn = "";
  private fine = 1;
  private late = 0;
  private last = 0;
  private doneAt: number | null = null;
  private frame = 0;
  private playing = false;

  constructor(
    private readonly play: StripPlay,
    private readonly squares: Squares,
    private readonly letters: ReadonlyMap<number, string>,
    private readonly past: Past,
    private readonly ground: Ground,
    private readonly sheets: Sheets,
  ) {
    const { strip, things, length } = play;
    this.painter = new BoardPainter(squares, things);
    this.measure = new Measure(squares, things, ground);
    this.hold = holdOf(strip, things, squares, ground, length);
    const { svg } = sheets;
    this.family = getComputedStyle(svg.querySelector("text") ?? svg).fontFamily;
  }

  /** For the board's size as it is now. */
  size(): void {
    const { board, under, letters, over } = this.sheets;
    const canvases = [under, letters, over];
    this.drawn = "";
    if (fit(this.painter, this.squares, board, this.past, canvases, this.fine))
      this.draw();
  }

  /**
   * What moves and what stands is found out by drawing a moment later than the first, and is kept apart from then on
   * (drawn/ink.ts). Done while the last letter settles and nobody sees it, so that no frame of the play waits for it.
   */
  prepare(): void {
    this.frame = requestAnimationFrame(() => {
      if (this.play.ms > 0) return;
      const soon = momentAt(this.play.strip, this.squares, SOON_MS);
      this.painter.under(paintOf(this.sheets.under), soon, this.ground, null);
      this.drawn = "";
      this.draw();
    });
  }

  /** It has begun, or is over. Before and after, the board is at its place and nothing past the grid is seen. With
   * less motion no clock runs, so what there is to see is drawn here. */
  plays(playing: boolean): void {
    if (playing === this.playing) return;
    this.playing = playing;
    if (playing) this.draw();
  }

  /** The show's clock has moved on. */
  tick(): void {
    const { play } = this;
    this.keepUp(this.draw() || play.done);
    if (!play.passes || play.held || !play.done || this.doneAt !== null) return;
    // It has stopped while the board comes back.
    this.doneAt = performance.now();
    const fade = (): void => {
      this.draw();
      if (this.pastSeen() > 0) this.frame = requestAnimationFrame(fade);
    };
    fade();
  }

  close(): void {
    cancelAnimationFrame(this.frame);
    for (const letter of this.hidden.values()) letter.style.visibility = "";
  }

  /** True when nothing has changed since it was drawn last. */
  private draw(): boolean {
    const { play, painter, ground, sheets } = this;
    const now = play.now();
    const past = this.pastSeen();
    const settled = this.hold.calm || play.held;
    const is = `${past} ${settled ? "" : play.ms} ${JSON.stringify(now)}`;
    if (is === this.drawn) return true;
    this.drawn = is;
    const veil = play.held ? this.measure.at(now) : this.hold.at(play.ms);
    const { cols } = this.squares;
    const { letters, family } = this;
    const face = { cols, letters, family, box: painter.box };

    const under = paintOf(sheets.under);
    painter.under(under, now, ground, veil);
    paintLight(under, face, now);
    painter.fadePast(under, past);
    sheets.svg.style.opacity = now.dark > 0 ? `${inDark(now.dark)}` : "";
    this.hide(now);
    if (sheets.letters !== null) {
      const paint = paintOf(sheets.letters);
      paint.clearRect(0, 0, painter.box.w, painter.box.h);
      paintLetters(paint, face, now, ground);
    }
    if (sheets.over !== null) {
      const paint = paintOf(sheets.over);
      painter.over(paint, now, ground);
      painter.fadePast(paint, past);
    }
    return false;
  }

  /** The letters that shine or leave, and no others. */
  private hide({ gone, lit }: Moment): void {
    const { hidden } = this;
    const own = new Set([...gone, ...lit].map(([cell]) => cell));
    for (const [cell, letter] of hidden)
      if (!own.has(cell)) {
        letter.style.visibility = "";
        hidden.delete(cell);
      }
    for (const cell of own) {
      if (hidden.has(cell)) continue;
      const of = `[data-letters="${cell}"]`;
      const letter = this.sheets.svg.querySelector<SVGElement>(of);
      if (letter === null) continue;
      letter.style.visibility = "hidden";
      hidden.set(cell, letter);
    }
  }

  private pastSeen(): number {
    const { play, doneAt } = this;
    if (!play.passes || play.held) return 1;
    if (doneAt !== null)
      return 1 - gently((performance.now() - doneAt) / PAST_OUT_MS);
    return this.playing ? gently((play.ms - PAST_FROM_MS) / PAST_IN_MS) : 0;
  }

  /** Where a device cannot keep up it has fewer points to paint while things move, and all of them at rest. */
  private keepUp(rests: boolean): void {
    const now = performance.now();
    this.late = now - this.last > LATE_MS && this.last > 0 ? this.late + 1 : 0;
    this.last = now;
    const fine = rests ? 1 : this.late >= LATE_FRAMES ? FEWER : this.fine;
    if (fine === this.fine) return;
    this.fine = fine;
    this.size();
  }
}

const paintOf = (sheet: HTMLCanvasElement): CanvasRenderingContext2D =>
  sheet.getContext("2d")!;
const gently = (t: number): number => {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
};
