// The one camera over a crew's puzzles: a reader leaning a little toward them, so the near ones are a
// touch larger. The shader (shaders.ts, VIEW) does the same sums for drawing; these are for fingers and
// for fitting the view. Pure. One unit is one puzzle's place.
import type { TilePlace } from "@crossy/protocol";

/** What is in the middle, and how many pixels one place is there. */
export interface Camera {
  readonly x: number;
  readonly y: number;
  readonly s: number;
}
/** The canvas in CSS pixels, and what other things stand over each of its edges. */
export interface Frame {
  readonly w: number;
  readonly h: number;
  readonly inset: {
    readonly l: number;
    readonly r: number;
    readonly t: number;
    readonly b: number;
  };
}
export interface Box {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** How far the reader leans, in radians off straight down. */
const PITCH = 0.3;
export const LEAN = [Math.sin(PITCH), Math.cos(PITCH)] as const;
/** The largest a place is drawn while the whole floor is in view, as a share of the shorter side. */
const LARGEST = 0.36;
/** The closest a reader can come, in pixels a place. */
const CLOSEST = 330;

export const clamp = (v: number, least: number, most: number): number =>
  Math.min(most, Math.max(least, v));

/** How far the eye is, in pixels. Far, so the lean is slight. */
export const focal = ({ w, h }: Pick<Frame, "w" | "h">): number =>
  3.4 * Math.max(w, h);

export function toScreen(
  frame: Frame,
  cam: Camera,
  { x, y, z = 0 }: TilePlace & { readonly z?: number },
): { x: number; y: number; s: number } {
  const [sin, cos] = LEAN;
  const f = focal(frame);
  const [dx, dy] = [x - cam.x, y - cam.y];
  const depth = f / cam.s - (dy * sin + z * cos);
  return {
    x: frame.w / 2 + (f * dx) / depth,
    y: frame.h / 2 - (f * (-dy * cos + z * sin)) / depth,
    s: f / depth,
  };
}

/** Where a point of the screen is on the floor. */
export function toFloor(
  frame: Frame,
  cam: Camera,
  px: number,
  py: number,
): TilePlace {
  const [sin, cos] = LEAN;
  const f = focal(frame);
  const right = (px - frame.w / 2) / f;
  const up = -(py - frame.h / 2) / f;
  const depth = f / cam.s;
  const dy = (-up * depth) / (cos - up * sin);
  return { x: cam.x + right * (depth - dy * sin), y: cam.y + dy };
}

/** The floor's edges: every puzzle and the table with its chairs, which stand out past its own place. */
export function edgesOf(places: readonly TilePlace[]): Box {
  let [x0, x1, y0, y1] = [-0.56, 0.56, -0.56, 0.56];
  for (const { x, y } of places) {
    x0 = Math.min(x0, x - 0.52);
    x1 = Math.max(x1, x + 0.52);
    y0 = Math.min(y0, y - 0.56);
    y1 = Math.max(y1, y + 0.56);
  }
  return { x0, y0, x1, y1 };
}

const roomIn = ({ w, h, inset }: Frame) => ({
  w: Math.max(1, w - inset.l - inset.r),
  h: Math.max(1, h - inset.t - inset.b),
});

/** The view with all of it in sight. */
export function fit(frame: Frame, { x0, y0, x1, y1 }: Box): Camera {
  const room = roomIn(frame);
  const most = Math.min(frame.w, frame.h) * LARGEST;
  let cam: Camera = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, s: 50 };
  // The lean makes the near edge wider than the far one, so the fit is found by trying.
  for (let i = 0; i < 8; i += 1) {
    const at = [
      { x: x0, y: y0 },
      { x: x1, y: y0 },
      { x: x0, y: y1 },
      { x: x1, y: y1 },
    ].map((corner) => toScreen(frame, cam, corner));
    const [xs, ys] = [at.map((p) => p.x), at.map((p) => p.y)];
    const [l, r, t, b] = [
      Math.min(...xs),
      Math.max(...xs),
      Math.min(...ys),
      Math.max(...ys),
    ];
    const s = Math.min(
      most,
      cam.s * Math.min(room.w / (r - l), room.h / (b - t)),
    );
    cam = {
      s,
      x: cam.x + ((l + r) / 2 - (frame.inset.l + room.w / 2)) / s,
      y: cam.y + ((t + b) / 2 - (frame.inset.t + room.h / 2)) / s,
    };
  }
  return cam;
}

/**
 * Closer or further, or along, with `held` kept under the point it was taken by. Never far past the whole
 * of it, and never so far aside that nothing is in sight. `whole` is the view with all of it in sight.
 */
export function moveTo(
  frame: Frame,
  cam: Camera,
  whole: Camera,
  edges: Box,
  s: number,
  px: number,
  py: number,
  held: TilePlace,
): Camera {
  const near = { ...cam, s: clamp(s, whole.s, Math.max(CLOSEST, whole.s)) };
  const now = toFloor(frame, near, px, py);
  // As far as the view may go: at the whole nowhere, and closer in as far as the edges.
  const span = (from: number, to: number, mid: number, seen: number) => {
    const slack = Math.max(0, (to - from - seen) / 2) + 0.25;
    return [mid - slack, mid + slack] as const;
  };
  const room = roomIn(frame);
  const at = near.s <= whole.s * 1.001;
  const [xl, xr] = span(edges.x0, edges.x1, whole.x, (room.w / near.s) * 0.9);
  const [yl, yr] = span(edges.y0, edges.y1, whole.y, (room.h / near.s) * 0.9);
  return at
    ? whole
    : {
        s: near.s,
        x: clamp(cam.x + held.x - now.x, xl, xr),
        y: clamp(cam.y + held.y - now.y, yl, yr),
      };
}

/** How many places fit in the view, of those there are. */
export const inView = (frame: Frame, cam: Camera, count: number): number => {
  const room = roomIn(frame);
  return clamp((room.w * room.h) / (cam.s * cam.s), 1, Math.max(1, count));
};

/**
 * How much of its colour a puzzle keeps at rest, from how many are in view: all of it up to about thirty,
 * and past fifty or so a breath. It follows the view and not age, so none fades for being old.
 */
export function colourAtRest(count: number): number {
  const far = clamp(Math.log(count / 30) / Math.log(56 / 30), 0, 1);
  return 1 - 0.94 * far * far * (3 - 2 * far);
}
