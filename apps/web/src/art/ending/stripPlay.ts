// A strip of boards as it plays on one screen (PROTOCOL.md section 12, "A strip of boards"): what there is to draw,
// and how far its one clock has come. Where everything is at that moment is for @crossy/boards to say, and for
// whoever draws it to ask (StripBoard.tsx).
import { boardAt, lengthOf, momentAt } from "@crossy/boards";
import type { GridSize, Moment } from "@crossy/boards";
import type { Strip } from "@crossy/protocol/boards";
import type { Past, Thing } from "../drawn/board";
import type { EndingPart } from "./part";

/** One that passes the grid takes this long to come back to its place. */
export const BACK_MS = 600;

export class StripPlay implements EndingPart {
  /** How long ago it began. */
  ms = 0;
  /** It stands at its last board and does not play. */
  held = false;
  readonly moves = true;
  readonly length: number;
  /** What can be drawn. A picture that did not come cannot. */
  readonly things: readonly Thing[];
  /** Something of it passes the grid, so the board steps back until all of it can be seen. */
  readonly passes: boolean;

  constructor(
    readonly strip: Strip,
    readonly grid: GridSize,
    readonly pictures: ReadonlyMap<string, CanvasImageSource>,
  ) {
    this.length = lengthOf(strip);
    this.things = strip.things.flatMap(({ id, on, over, drawing }): Thing[] => {
      if (drawing !== undefined) return [{ id, on, over, drawing }];
      const image = pictures.get(id);
      return image === undefined ? [] : [{ id, on, over, image }];
    });
    this.passes = Math.max(...pastOf(strip, grid)) > A_LINE;
  }

  /** Its last board has been held already. */
  tail(): number {
    return this.passes ? BACK_MS : 0;
  }
  /** What is on the last board, the lowest first, and then what its letters spell. */
  get words(): readonly (string | null)[] {
    const { things, line } = boardAt(this.strip, this.strip.boards.length - 1);
    const said = [...things.map(({ alt }) => alt), line];
    const all = said.filter((one) => one !== null);
    return all.length > 0 ? all : [null];
  }
  get done(): boolean {
    return this.ms >= this.length;
  }
  now(): Moment {
    return momentAt(this.strip, this.grid, this.ms);
  }
  async rewind(): Promise<void> {
    this.ms = 0;
    this.held = false;
  }
  /** Its last board and nothing before it. */
  async hold(): Promise<void> {
    this.ms = this.length;
    this.held = true;
  }
  /** True when it came any further. */
  tick(ms: number): boolean {
    const was = this.ms;
    this.ms = Math.min(ms, this.length);
    return this.ms !== was;
  }
  close(): void {}
}

/** As far past the grid as its own line goes, for which nothing makes room. */
const A_LINE = 0.25;

/** How far anything of it is past the grid on each side, in squares, on any of its boards. */
export function pastOf({ boards }: Strip, { cols, rows }: GridSize): Past {
  let [top, right, bottom, left] = [0, 0, 0, 0];
  for (const { things = {} } of boards)
    for (const { frame } of Object.values(things)) {
      if (frame === undefined) continue;
      top = Math.max(top, -frame.y);
      right = Math.max(right, frame.x + frame.w - cols);
      bottom = Math.max(bottom, frame.y + frame.h - rows);
      left = Math.max(left, -frame.x);
    }
  return [top, right, bottom, left];
}
