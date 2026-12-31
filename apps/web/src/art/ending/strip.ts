// A film run through once: its frames laid one on the other on a canvas, in order, as far as it is asked
// (film.ts says why the page does this itself). A frame says only what changes, so none can be passed over;
// the few that come next are unpacked ahead, so that laying one costs next to nothing.
import type { Film, Frame } from "./film";

/** An unpacked frame, as `createImageBitmap` gives it. */
export type Unpacked = CanvasImageSource & {
  readonly width: number;
  readonly height: number;
  close?(): void;
};
export type Unpack = (frame: Frame, type: string) => Promise<Unpacked>;

/** By the browser, away from the page's own thread where it can be. */
export const unpack: Unpack = (frame, type) =>
  createImageBitmap(new Blob([frame.bytes], { type }));

/** How many frames are unpacked before their time. */
const AHEAD = 5;

export class Strip {
  /** The picture as far as it has come. */
  readonly canvas: HTMLCanvasElement;
  private readonly paint: CanvasRenderingContext2D;
  /** The frame it stands at: -1 before the first. */
  private at = -1;
  /** What was in the last frame's place, for one that gives it back. */
  private before: ImageData | null = null;
  private readonly coming = new Map<number, Promise<void>>();
  private readonly ready = new Map<number, Unpacked>();
  private gone = false;
  /** A frame will not open, so it stands at the one before for good. */
  private stuck = false;

  constructor(
    readonly film: Film,
    private readonly unpacking: Unpack = unpack,
  ) {
    this.canvas = document.createElement("canvas");
    this.canvas.width = film.w;
    this.canvas.height = film.h;
    this.paint = this.canvas.getContext("2d")!;
  }

  get index(): number {
    return this.at;
  }
  /** It has come as far as it will. */
  get ended(): boolean {
    return this.stuck || this.at === this.film.frames.length - 1;
  }

  /** The frame that stands at `ms` of its one round. The last one stands for good. */
  frameAt(ms: number): number {
    const { frames } = this.film;
    let end = 0;
    for (let i = 0; i < frames.length - 1; i += 1) {
      end += frames[i]!.ms;
      if (ms < end) return i;
    }
    return frames.length - 1;
  }

  /** Lay what has been unpacked, up to this frame. True when the picture changed. */
  show(to: number): boolean {
    let changed = false;
    while (this.at < to && this.ready.has(this.at + 1)) {
      this.lay(this.ready.get(this.at + 1)!);
      changed = true;
    }
    this.fetch();
    return changed;
  }

  /** Lay every frame up to this one, however long they take to unpack. */
  async reach(to: number): Promise<void> {
    while (this.at < to && !this.gone && !this.stuck) {
      this.fetch();
      await this.coming.get(this.at + 1);
      this.show(to);
    }
  }

  /** Lets go of what was unpacked and not laid. The picture stays as it is. */
  close(): void {
    this.gone = true;
    this.ready.forEach((one) => one.close?.());
    this.ready.clear();
  }

  private fetch(): void {
    const { frames, type } = this.film;
    const end = Math.min(this.at + AHEAD, frames.length - 1);
    for (let i = this.at + 1; i <= end && !this.gone; i += 1) {
      if (this.coming.has(i)) continue;
      const one = this.unpacking(frames[i]!, type).then(
        (unpacked) => {
          if (this.gone) unpacked.close?.();
          else this.ready.set(i, unpacked);
        },
        () => {
          this.stuck = true;
        },
      );
      this.coming.set(i, one);
    }
  }

  private lay(unpacked: Unpacked): void {
    const { paint, canvas } = this;
    const { frames } = this.film;
    const last = frames[this.at];
    if (last?.then === "clears")
      paint.clearRect(last.x, last.y, last.w, last.h);
    if (last?.then === "goes back" && this.before !== null)
      paint.putImageData(this.before, last.x, last.y);
    this.before = null;
    this.at += 1;
    this.ready.delete(this.at);
    this.coming.delete(this.at);
    const { x, y, w, h, replaces, then } = frames[this.at]!;
    if (frames.length === 1) {
      // Only now is it known how large one that does not move is.
      canvas.width = unpacked.width;
      canvas.height = unpacked.height;
      paint.drawImage(unpacked, 0, 0);
    } else {
      if (then === "goes back") this.before = paint.getImageData(x, y, w, h);
      if (replaces) paint.clearRect(x, y, w, h);
      paint.drawImage(unpacked, x, y);
    }
    unpacked.close?.();
  }
}
