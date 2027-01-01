// One thing of a board as it is drawn, and what is kept of it. At each frame only what moves is drawn again: the
// shapes before the first that moved and after the last are kept as pictures, and a thing that stands still is one
// picture whole. All of it is thrown away when the board changes size.
import { shapesAt } from "@crossy/boards";
import type { Shape, ThingAt } from "@crossy/boards";
import type { Drawing } from "@crossy/protocol/boards";
import { paintShapes } from "./paint";
import type { Lie, Paint } from "./paint";

export const sheetOf = (w: number, h: number): HTMLCanvasElement => {
  const sheet = document.createElement("canvas");
  sheet.width = Math.max(1, w);
  sheet.height = Math.max(1, h);
  return sheet;
};

/** What a thing is drawn by. */
export type Body =
  | { readonly drawing: Drawing; readonly image?: undefined }
  | { readonly image: CanvasImageSource; readonly drawing?: undefined };

/** Where on the canvas all of it is, in whole points. */
export interface Region {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** Fewer shapes than this are as quick to draw again as to keep. */
const WORTH = 4;

const sameShape = (a: Shape, b: Shape): boolean =>
  a.path === b.path &&
  a.glow === b.glow &&
  a.color === b.color &&
  a.see === b.see &&
  a.line === b.line &&
  a.m.every((v, i) => v === b.m[i]) &&
  a.inside.length === b.inside.length &&
  a.inside.every(({ path, m }, i) => {
    const other = b.inside[i]!;
    return path === other.path && m.every((v, j) => v === other.m[j]);
  });

/** Shapes that have not moved, as a picture, and how many there are in it. */
class Kept {
  count = 0;
  private sheet: HTMLCanvasElement | null = null;

  empty(): void {
    this.count = 0;
  }
  /** Its picture with `count` shapes of these, from one end or the other. */
  hold(
    region: Region,
    count: number,
    draw: (paint: Paint) => void,
    more: boolean,
  ): void {
    this.sheet ??= sheetOf(region.w, region.h);
    const paint = this.sheet.getContext("2d")!;
    if (!more) paint.clearRect(0, 0, region.w, region.h);
    draw(paint);
    this.count = count;
  }
  lay(paint: Paint, { x, y }: Region): void {
    if (this.count > 0) paint.drawImage(this.sheet!, x, y);
  }
}

export class Ink {
  private shapes: readonly Shape[] = [];
  private readonly below = new Kept();
  private readonly above = new Kept();
  private whole: HTMLCanvasElement | null = null;
  /** What the whole was drawn as, and what was drawn last. */
  private wholeIs = "";
  private was = "";

  constructor(
    private readonly body: Body,
    private readonly region: Region,
    private readonly lie: Lie,
    /** Takes away what is not on the squares it keeps to. */
    private readonly cut: ((paint: Paint) => void) | null,
  ) {}

  /** All of it, solid, where it lies. */
  draw(paint: Paint, at: ThingAt, colors: readonly string[]): void {
    const is = this.keyOf(at, colors);
    const still = is === this.was;
    this.was = is;
    if (this.cut !== null || still)
      paint.drawImage(this.asOne(at, colors), this.region.x, this.region.y);
    else this.ink(paint, at, colors);
  }

  /** As one picture, for whatever is done to it whole. */
  asOne(at: ThingAt, colors: readonly string[]): HTMLCanvasElement {
    const { w, h, x, y } = this.region;
    this.whole ??= sheetOf(w, h);
    const is = this.keyOf(at, colors);
    if (this.wholeIs === is) return this.whole;
    this.wholeIs = is;
    const paint = this.whole.getContext("2d")!;
    paint.clearRect(0, 0, w, h);
    this.ink(paint, at, colors, -x, -y);
    this.cut?.(paint);
    return this.whole;
  }

  private keyOf({ state }: ThingAt, colors: readonly string[]): string {
    return this.body.drawing === undefined ? "" : `${state} ${colors.join()}`;
  }

  private ink(
    paint: Paint,
    at: ThingAt,
    colors: readonly string[],
    dx = 0,
    dy = 0,
  ): void {
    const { region, body } = this;
    const lie = { ...this.lie, x: this.lie.x + dx, y: this.lie.y + dy };
    if (body.drawing === undefined) {
      const { x, y, across, down } = lie;
      paint.drawImage(body.image, x, y, across, down);
      return;
    }
    const { drawing } = body;
    const shapes = shapesAt(drawing, at.state, colors);
    const before = this.shapes;
    this.shapes = shapes;
    const most = Math.min(shapes.length, before.length);
    let head = 0;
    while (head < most && sameShape(shapes[head]!, before[head]!)) head += 1;
    let tail = 0;
    while (
      tail < most - head &&
      sameShape(
        shapes[shapes.length - 1 - tail]!,
        before[before.length - 1 - tail]!,
      )
    )
      tail += 1;
    const here = {
      ...this.lie,
      x: this.lie.x - region.x,
      y: this.lie.y - region.y,
    };
    const some = (from: number, to: number) => (on: Paint) =>
      paintShapes(on, drawing, shapes, here, from, to);

    const { below, above } = this;
    if (head < below.count) below.empty();
    if (head - below.count >= WORTH)
      below.hold(region, head, some(below.count, head), below.count > 0);
    // What is above goes on top of what moves, so a shape that has come to rest cannot be added to it.
    if (tail < above.count) above.empty();
    if (tail >= WORTH && above.count === 0)
      above.hold(
        region,
        tail,
        some(shapes.length - tail, shapes.length),
        false,
      );

    const to = { ...region, x: region.x + dx, y: region.y + dy };
    below.lay(paint, to);
    paintShapes(
      paint,
      drawing,
      shapes,
      lie,
      below.count,
      shapes.length - above.count,
    );
    above.lay(paint, to);
  }
}
