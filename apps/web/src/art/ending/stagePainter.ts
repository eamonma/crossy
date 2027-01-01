// One show on the canvases of one page, moment by moment (PROTOCOL.md section 12, "A show"). The board itself lies
// under both and is never touched: its squares, lines, numbers and letters are the room's own.
//
//   floor   the squares that are no longer as the board has them, each drawn whole when it changes and not before
//   top     what has left its square, the dark, and what is above the dark, drawn anew at every moment
//
// So at the first moment there is nothing on either, and a show that moves ten letters of two hundred draws ten.
import { openStage } from "@crossy/stage";
import type {
  Painted,
  PaintedLetter,
  PaintedSquare,
  Pose,
  Scene,
  Stage,
} from "@crossy/stage";
import type { Puzzle } from "../../domain/types";
import type { Hands } from "../../grid/hands";
import { widthOf } from "../drawn/fit";
import { groundOf } from "../ground";
import type { Room } from "../room";
import {
  awayOf,
  FACES,
  paintBare,
  paintDark,
  paintLetter,
  paintProp,
  paintSquare,
} from "./stageInk";
import type { Lie, StageColors } from "./stageInk";
import { Pace } from "./pace";
import type { StagePlay } from "./stagePlay";

export interface Sheets {
  readonly board: HTMLElement;
  readonly floor: HTMLCanvasElement;
  readonly top: HTMLCanvasElement;
}

type Resting = PaintedLetter | PaintedSquare;
type Grid = Pick<Puzzle, "cols" | "rows" | "blocks">;

/** The solved board as a stage is told of it: a row to a string, and `#` for a black square. */
export const rowsOf = (
  { cols, rows, blocks }: Grid,
  letters: ReadonlyMap<number, string>,
): readonly string[] =>
  Array.from({ length: rows }, (_, row) =>
    Array.from({ length: cols }, (_, col) => {
      const cell = row * cols + col;
      return blocks.has(cell) ? "#" : letters.get(cell)?.[0] || "-";
    }).join(""),
  );

const A_HAIR = 1e-4;
export class StagePainter {
  private readonly stage: Stage;
  private readonly colors: StageColors | null;
  /** Where the grid lies on the canvas over it, and on the floor. */
  private readonly lie = { x: 0, y: 0, unit: 0 };
  private readonly ground = { x: 0, y: 0, unit: 0 };
  private room: Room = [0, 0, 0, 0];
  private readonly pace = new Pace();
  /** What is on each square of the floor, where that was ever drawn. */
  private readonly laid = new Map<number, string>();
  private isTopBare = true;
  private gone = false;

  constructor(
    private readonly play: StagePlay,
    private readonly puzzle: Puzzle,
    private readonly letters: ReadonlyMap<number, string>,
    private readonly hands: Hands,
    private readonly sheets: Sheets,
  ) {
    this.stage = openStage(play.show, rowsOf(puzzle, letters));
    this.colors = colorsOf(sheets.board);
    if (play.show.events.some(({ paper }) => paper !== undefined))
      void facesComing().then(() => {
        // One that plays takes them up at its next moment.
        if (!this.gone && play.held) this.draw();
      });
  }

  /** For the board's size as it is now, with so much of the room round it as the show may want. */
  size(room: Room): void {
    const { board, floor } = this.sheets;
    const { cols, rows } = this.puzzle;
    const width = widthOf(board);
    if (!(width > 0)) return;
    this.room = room;
    const unit = (width * window.devicePixelRatio) / cols;
    this.ground.unit = unit;
    fit(floor, Math.round(cols * unit), Math.round(rows * unit));
    // A canvas that is given a size is wiped.
    this.laid.clear();
    this.fitTop();
    this.draw();
  }
  private fitTop(): void {
    const { top } = this.sheets;
    const { cols, rows } = this.puzzle;
    const share = window.devicePixelRatio * this.pace.fine;
    const unit = this.ground.unit * this.pace.fine;
    const [above, right, below, left] = this.room.map((px) =>
      Math.ceil(px * share),
    ) as unknown as Room;
    Object.assign(this.lie, { x: left, y: above, unit });
    fit(
      top,
      left + Math.round(cols * unit) + right,
      above + Math.round(rows * unit) + below,
    );
    Object.assign(top.style, {
      left: `${-left / share}px`,
      top: `${-above / share}px`,
      width: `${top.width / share}px`,
      height: `${top.height / share}px`,
    });
    this.isTopBare = true;
  }

  /** The show's clock has moved on. */
  tick(): void {
    this.draw();
    if (!this.pace.frame(this.play.done)) return;
    this.fitTop();
    this.draw();
  }

  draw(): void {
    const { colors, lie, play, puzzle } = this;
    const [floor, top] = [this.sheets.floor, this.sheets.top].map((sheet) =>
      sheet.getContext("2d"),
    );
    if (!floor || !top || colors === null || lie.unit === 0) return;
    const scene = this.stage.at(play.ms);
    const { resting, rest } = sorted(scene, puzzle);
    this.sheets.board.style.transform = place(scene.board, puzzle);
    this.lay(floor, scene, resting, colors);

    if (rest.length === 0 && this.isTopBare) return;
    top.setTransform(1, 0, 0, 1, 0, 0);
    top.clearRect(0, 0, this.sheets.top.width, this.sheets.top.height);
    this.isTopBare = rest.length === 0;
    for (const one of rest) this.paint(top, lie, one, colors);
    top.globalAlpha = 1;
  }

  close(): void {
    this.gone = true;
  }

  private paint(
    paint: CanvasRenderingContext2D,
    lie: Lie,
    one: Painted,
    colors: StageColors,
  ): void {
    const { puzzle, letters, hands } = this;
    if (one.what === "dark") return paintDark(paint, lie, puzzle, one);
    if (one.what === "prop") return paintProp(paint, lie, one);
    const see = one.see * nearness(one.at, puzzle);
    if (see === 0) return;
    if (one.what === "square")
      return paintSquare(paint, lie, { ...one, see }, colors);
    const away = awayOf(one.at, middleOf(puzzle, one.n));
    const value = letters.get(one.n) ?? "";
    const hand = hands.get(one.n)?.path;
    paintLetter(paint, lie, { ...one, see }, value, away, colors, hand);
  }

  /** The squares that changed, each whole. One is left alone for as long as it is as the board has it. */
  private lay(
    paint: CanvasRenderingContext2D,
    scene: Scene,
    resting: ReadonlyMap<number, Resting>,
    colors: StageColors,
  ): void {
    const { puzzle, laid } = this;
    const lie = this.ground;
    const counts = countsOf(scene, puzzle);
    const papers = new Map(scene.cells.map(({ n, color }) => [n, color]));
    for (let cell = 0; cell < puzzle.cols * puzzle.rows; cell += 1) {
      const one = resting.get(cell);
      const paper = papers.get(cell);
      const own = one?.what === "letter" ? one.ink[colors.light] : one?.color;
      const count = counts.get(cell) ?? LEAST;
      const is =
        one === undefined
          ? `nobody ${paper} ${count}`
          : one.see === 1 && !own && !paper
            ? AS_IT_IS
            : `${one.see} ${own} ${paper}`;
      if (is === (laid.get(cell) ?? AS_IT_IS)) continue;
      laid.set(cell, is);
      paintBare(
        paint,
        lie,
        puzzle,
        cell,
        paper ?? colors.square,
        {
          number: puzzle.numbers.get(cell),
          counts: count,
          circle: puzzle.circles.has(cell),
          shaded: puzzle.shadedCircles?.has(cell) === true,
        },
        colors,
      );
      if (one !== undefined) this.paint(paint, lie, one, colors);
    }
  }
}
const AS_IT_IS = "as it is";

/** A number tells of the letter in its square. Where that is hardly seen or has left, the number steps back with it,
 * so that what stands there in the show does not stand on a 13. */
function countsOf({ painted }: Scene, grid: Grid): Map<number, number> {
  const counts = new Map<number, number>();
  for (const one of painted) {
    if (one.what !== "letter") continue;
    const there = one.see * (1 - awayOf(one.at, middleOf(grid, one.n)));
    counts.set(one.n, Math.round(Math.max(LEAST, there) * 20) / 20);
  }
  return counts;
}
const LEAST = 0.2;

function fit(canvas: HTMLCanvasElement, w: number, h: number): void {
  canvas.width = w;
  canvas.height = h;
}

const middleOf = ({ cols }: Pick<Grid, "cols">, cell: number) =>
  [(cell % cols) + 0.5, Math.floor(cell / cols) + 0.5] as const;

/** The whole board turns and grows about its middle. */
function place(
  { x, y, turn, size }: Pose,
  { cols, rows }: Pick<Grid, "cols" | "rows">,
): string {
  if (x === 0 && y === 0 && turn === 0 && size === 1) return "";
  const share = (squares: number, of: number): string =>
    `${((squares / of) * 100).toFixed(3)}%`;
  return `translate(${share(x, cols)}, ${share(y, rows)}) rotate(${turn.toFixed(3)}deg) scale(${size.toFixed(4)})`;
}

/** As far past the grid as anything of a show is seen, in squares. */
export const FAR = 4;
/** And as a letter or a black square is, whole for the first of these. */
const GONE = 2.2;
/** Whoever stages a show has the board before them and not the page under it. So what is sent off the board leaves the
 * page as it goes, and does not lie about on it. */
function nearness({ x, y }: Pose, { cols, rows }: Grid): number {
  const past = Math.max(-x, x - cols, -y, y - rows);
  return Math.min(1, Math.max(0, (GONE - past) / (GONE - 1)));
}

/** Half of the diagonal of a square, and a hair for what is drawn at its edge. */
const REACH = 0.78;
/**
 * Who stands in their own squares and can be drawn there, and everybody else in the order they are painted. Somebody
 * at rest who is over what has left its place stays over it.
 */
function sorted(
  { painted }: Scene,
  grid: Grid,
): { resting: Map<number, Resting>; rest: readonly Painted[] } {
  const resting = new Map<number, Resting>();
  const rest: Painted[] = [];
  const moved: Pose[] = [];
  let isCovered = false;
  for (const one of painted) {
    if (one.what === "dark" || one.what === "prop") isCovered = true;
    else if (!isCovered && isAtRest(one, grid)) {
      const isUnder = moved.every(
        ({ x, y, size }) =>
          Math.hypot(x - one.at.x, y - one.at.y) > REACH * (1 + size),
      );
      if (isUnder) {
        resting.set(one.n, one);
        continue;
      }
    } else if (!isCovered) moved.push(one.at);
    rest.push(one);
  }
  return { resting, rest };
}
function isAtRest(one: Resting, grid: Grid): boolean {
  const { x, y, turn, size } = one.at;
  const [left, top] = middleOf(grid, one.n);
  return (
    Math.abs(x - left) < A_HAIR &&
    Math.abs(y - top) < A_HAIR &&
    Math.abs(turn) < A_HAIR &&
    Math.abs(size - 1) < A_HAIR &&
    (one.what === "letter"
      ? one.paper === null
      : one.round === 0 && one.eyes === null)
  );
}

/** Read where the board is drawn, so of this person's palette, by day or by night, or a TV's. */
function colorsOf(board: HTMLElement): StageColors | null {
  const ground = groundOf(board);
  if (ground === null) return null;
  const [r, g, b] = ground.square;
  const style = getComputedStyle(board);
  const read = (name: string): string => style.getPropertyValue(name).trim();
  const text = board.querySelector("svg.board text");
  return {
    light: 0.3 * r + 0.59 * g + 0.11 * b > 127 ? "day" : "night",
    square: read("--cell-default"),
    block: read("--cell-block"),
    letter: read("--letter"),
    line: read("--stroke"),
    frame: read("--board-frame"),
    number: read("--clue-number"),
    circle: read("--circle"),
    family: getComputedStyle(text ?? board).fontFamily,
  };
}

/** The faces of a magazine, fetched by whoever has a show that cuts letters out of one. */
let faces: Promise<unknown> | null = null;
const facesComing = (): Promise<unknown> =>
  (faces ??= import("./stageFaces").then(({ bring }) =>
    bring(Object.values(FACES)),
  ));
