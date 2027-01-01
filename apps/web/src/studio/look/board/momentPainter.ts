// One moment of a dressed puzzle on the canvases of the Look step, by the code that draws it in a room (art/drawn,
// art/ending). The Studio's own part is only when to draw: a maker goes to any moment, and a room plays them in order.
import { momentAt } from "@crossy/boards";
import { BoardPainter } from "../../../art/drawn/board";
import type { Past } from "../../../art/drawn/board";
import { fit } from "../../../art/drawn/fit";
import { Measure, holdOf } from "../../../art/drawn/hold";
import { whileSolving } from "../../../art/drawn/quiet";
import { inDark, paintLetters, paintLight } from "../../../art/ending/letters";
import { NO_HANDS } from "../../../grid/hands";
import type { Ground } from "../../../art/ground";
import type { Scene } from "../scene";

export interface Sheets {
  readonly board: HTMLElement;
  readonly under: HTMLCanvasElement;
  readonly letters: HTMLCanvasElement;
}
/** In a room the ending comes up over the board being solved for this long, and with it the full strength of what was
 * faint while people solved (ending.css). */
const COMES_UP_MS = 320;

export class MomentPainter {
  private readonly painter: BoardPainter;
  /** What a letter needs, and what more a board holds back while somebody solves on it. */
  private readonly measure: Measure;
  private readonly quiet: Float32Array;
  private hold: ReturnType<typeof holdOf> | null = null;
  private readonly family: string;
  private readonly hidden = new Map<number, SVGElement>();

  constructor(
    private readonly scene: Scene,
    private readonly ground: Ground,
    private readonly sheets: Sheets,
  ) {
    const { squares, things, strip } = scene;
    this.painter = new BoardPainter(squares, things);
    this.measure = new Measure(squares, things, ground);
    this.quiet = new Measure(squares, things, ground, whileSolving(ground)).at(
      momentAt(strip, squares, 0),
    );
    const text = sheets.board.querySelector("svg text");
    this.family = getComputedStyle(text ?? sheets.board).fontFamily;
  }

  /** Fit the canvases to the board. What passes the grid has as much room as it is given. */
  size(past: Past): void {
    const { board, under, letters } = this.sheets;
    fit(this.painter, this.scene.squares, board, past, [under, letters]);
  }

  /** The board at a moment. `playing`: the next one follows, so what comes is looked at ahead of its time. */
  draw(ms: number, playing: boolean): void {
    const { scene, painter, ground, sheets } = this;
    const { squares, strip, things, length, board } = scene;
    if (!(painter.box.w > 0)) return;
    const now = momentAt(strip, squares, ms);
    let veil: Float32Array;
    if (ms <= 0) veil = this.quiet;
    else if (playing) {
      this.hold ??= holdOf(strip, things, squares, ground, length);
      veil = this.hold.at(ms);
    } else veil = this.measure.at(now);
    if (ms > 0 && ms < COMES_UP_MS) {
      const share = ms / COMES_UP_MS;
      const held = veil;
      veil = held.map((v, cell) => v * share + this.quiet[cell]! * (1 - share));
    }
    const under = sheets.under.getContext("2d")!;
    const over = sheets.letters.getContext("2d")!;
    const { family } = this;
    const face = {
      cols: squares.cols,
      letters: board.letters,
      // A maker types.
      hands: NO_HANDS,
      family,
      box: painter.box,
    };
    painter.under(under, now, ground, veil);
    paintLight(under, face, now);
    over.clearRect(0, 0, painter.box.w, painter.box.h);
    paintLetters(over, face, now, ground);
    const svg = sheets.board.querySelector<SVGSVGElement>("svg.board");
    if (svg !== null)
      svg.style.opacity = now.dark > 0 ? `${inDark(now.dark)}` : "";
    this.hide(new Set([...now.gone, ...now.lit].map(([cell]) => cell)));
  }

  /** The board's own letters that are drawn here instead. */
  private hide(own: ReadonlySet<number>): void {
    for (const [cell, letter] of this.hidden)
      if (!own.has(cell) || !letter.isConnected) {
        letter.style.visibility = "";
        this.hidden.delete(cell);
      }
    for (const cell of own) {
      if (this.hidden.has(cell)) continue;
      const letter = this.sheets.board.querySelector<SVGElement>(
        `[data-letters="${cell}"]`,
      );
      if (letter === null) continue;
      letter.style.visibility = "hidden";
      this.hidden.set(cell, letter);
    }
  }

  close(): void {
    this.hide(new Set());
    const svg = this.sheets.board.querySelector<SVGSVGElement>("svg.board");
    if (svg !== null) svg.style.opacity = "";
  }
}
