// Where the reader looks from: at all of a crew's puzzles, or closer in, and on the way between the two. Pure.
import type { TilePlace } from "@crossy/protocol";
import { fit, moveTo, toFloor, toScreen } from "./camera";
import type { Box, Camera, Frame } from "./camera";

/** Seconds from one view to another. */
const GLIDES = 0.5;

export class View {
  frame: Frame = { w: 1, h: 1, inset: { l: 0, r: 0, t: 0, b: 0 } };
  /** The view as it is, and the one with everything in sight. */
  cam: Camera = { x: 0, y: 0, s: 60 };
  whole: Camera = this.cam;
  /** Closer in than that. */
  near = false;
  private edges: Box = { x0: -1, x1: 1, y0: -1, y1: 1 };
  private grain = 1;
  private glide: { from: Camera; to: Camera | null; k: number } | null = null;

  /** The floor has other edges. */
  refit(edges: Box, grain = this.grain): void {
    this.edges = edges;
    this.grain = grain;
    this.whole = fit(this.frame, edges, grain);
    if (!this.near && this.glide === null) this.cam = this.whole;
  }
  /**
   * The canvas has another size. With `by`, how far right of and below the new one's corner the old one's
   * was, nothing on the floor moves at first and then all of it comes to its place in the new one.
   */
  resize(frame: Frame, by: TilePlace | null = null): void {
    const { cam, frame: from } = this;
    this.frame = frame;
    if (by !== null) {
      const middle = toFloor(from, cam, from.w / 2, from.h / 2);
      const at = toScreen(frame, { ...middle, s: cam.s }, middle);
      this.cam = {
        s: cam.s,
        x: middle.x - (from.w / 2 + by.x - at.x) / cam.s,
        y: middle.y - (from.h / 2 + by.y - at.y) / cam.s,
      };
      this.showAll();
    }
    this.refit(this.edges);
  }
  floorAt(x: number, y: number): TilePlace {
    return toFloor(this.frame, this.cam, x, y);
  }
  /**
   * How far the table may reach on the screen, chairs and all, before it is off the nearer side. A few puzzles
   * lie all to one side of it, and then it is not in the middle.
   */
  get tableRoom(): number {
    const { x } = toScreen(this.frame, this.whole, { x: 0, y: 0 });
    return Math.min(x, this.frame.w - x);
  }
  /** It is on its way from one view to another. */
  get moves(): boolean {
    return this.glide !== null;
  }
  /** Bring a point of the floor to the middle. */
  goTo({ x, y }: TilePlace): void {
    this.glide = { from: this.cam, to: { x, y, s: this.cam.s }, k: 0 };
  }
  /** It is on its way nowhere, and is held by whoever says where it is. */
  stay(): void {
    this.glide = null;
  }
  showAll(): void {
    this.near = false;
    this.glide = { from: this.cam, to: null, k: 0 };
  }
  /** So many pixels a place, with `held` kept under this point of the screen. */
  look(s: number, x: number, y: number, held: TilePlace): void {
    const { frame, cam, whole, edges, grain } = this;
    this.glide = null;
    this.cam = moveTo(frame, cam, whole, edges, s, x, y, held, grain);
    this.near = this.cam.s > whole.s * 1.001;
  }
  zoomBy(times: number): void {
    const { w, h } = this.frame;
    this.look(this.cam.s * times, w / 2, h / 2, this.floorAt(w / 2, h / 2));
  }

  /** False once it has come to where it was going. */
  step(dt: number, still: boolean): boolean {
    const { glide } = this;
    if (glide === null) return false;
    glide.k = still ? 1 : Math.min(1, glide.k + dt / GLIDES);
    const e = 1 - (1 - glide.k) ** 3.2;
    const { from } = glide;
    const to = glide.to ?? this.whole;
    this.cam = {
      x: from.x + (to.x - from.x) * e,
      y: from.y + (to.y - from.y) * e,
      s: from.s * (to.s / from.s) ** e,
    };
    if (glide.k === 1) {
      this.glide = null;
      this.cam = to;
    }
    return true;
  }
}
