// Where the rink and its mallets are on a crew's floor: the rink's own points and the floor's places, the view with all
// of it in, the edge that a flicked glass finds, and the bare ground beside the table that a mallet stands on. Pure.
import { NUMBERS, Rink } from "@crossy/air-hockey";
import type { Side, XY } from "@crossy/air-hockey";
import { bellAt } from "../bell";
import { fit, toFloor, toScreen } from "../camera";
import type { Camera, Frame } from "../camera";
import type { FloorChair } from "../look";
import { clamp } from "../math";
import { THICK } from "../measures";
import { CHAIR_REACH, chairPose } from "../seats";
import type { Slab } from "../things";
import type { Edge } from "./fence";

const { rink: R, glass: G, mallet: M } = NUMBERS;

/** Half the rink inside its wall, and the round of its corners, in places. */
export const HALF: XY = {
  x: R.halfWidth / R.perPlace,
  y: R.halfLength / R.perPlace,
};
export const CORNER = R.corner / R.perPlace;
/** How much of each end is goal. */
export const GAP = R.gap;
/** How high the ice is over the puzzles, how high and thick the wall is, and how deep a goal, in places. */
export const ICE = 0.014;
export const WALL = { high: 0.115, thick: 0.108 } as const;
export const POCKET = 0.3;
export const MALLET = M.radius / R.perPlace;
export const PUCK = G.radius / R.perPlace;
/** The bare ground, under what lies on it. */
export const GROUND = -THICK;

/** Something on the floor or over it: `y` goes toward the reader, as the floor's own does, and `z` up. */
export interface Stands extends XY {
  readonly z: number;
  /** Its radius, in places. */
  readonly size: number;
}

export const placeOf = (p: XY): XY => ({
  x: (p.x - Rink.middle.x) / R.perPlace,
  y: (p.y - Rink.middle.y) / R.perPlace,
});
export const pointOf = (p: XY): XY => ({
  x: p.x * R.perPlace + Rink.middle.x,
  y: p.y * R.perPlace + Rink.middle.y,
});

/** What the score and the way out need over the rink, or at its side. */
const BAR = { high: 58, wide: 172 } as const;
const EDGE = 8;

/**
 * The view with all of the rink in it, upright. With enough floor at its sides, as in a wide window, what is written
 * stands there and the rink has all of the height.
 */
export function rinkView({ w, h }: Pick<Frame, "w" | "h">): {
  readonly cam: Camera;
  readonly isBeside: boolean;
} {
  const [wide, tall] = [HALF.x + WALL.thick, HALF.y + POCKET];
  const box = { x0: -wide, x1: wide, y0: -tall, y1: tall };
  const seen = (t: number): Camera =>
    fit({ w, h, inset: { l: 3, r: 3, t, b: EDGE } }, box);
  const cam = seen(EDGE);
  return w / 2 - wide * cam.s >= BAR.wide
    ? { cam, isBeside: true }
    : { cam: seen(BAR.high), isBeside: false };
}

/** Where the wall is to be as it shows itself: round what is seen of the floor from afar, clear of the card and the bell. */
export function edgeOf(frame: Frame, whole: Camera): Edge {
  const { s } = rinkView(frame).cam;
  const thick = WALL.thick * s;
  const [l, r] = [2 + thick, frame.w - 2 - thick];
  const [t, b] = [
    frame.inset.t - 18 + thick,
    frame.h - frame.inset.b + 2 - thick,
  ];
  const at = (x: number, y: number): XY => toFloor(frame, whole, x, y);
  const [a, c, d, e] = [at(l, t), at(r, t), at(l, b), at(r, b)];
  const low = { x: Math.max(a.x, d.x), y: a.y };
  const high = { x: Math.min(c.x, e.x), y: d.y };
  return {
    middle: { x: (low.x + high.x) / 2, y: (low.y + high.y) / 2 },
    half: { x: (high.x - low.x) / 2, y: (high.y - low.y) / 2 },
    // As round on the screen as in play.
    corner: (CORNER * s) / whole.s,
  };
}

/** A mallet's radius beside the table, in pixels: as large as in play, near enough, and always so. */
export const STANDS_PX = 28;
const CLEAR = 5;

export interface Around {
  readonly frame: Frame;
  /** The view with everything in sight. */
  readonly whole: Camera;
  readonly slabs: readonly Slab[];
  readonly chairs: readonly FloorChair[];
  /** The table's radius in places in that view, once it is up and while it is down. */
  readonly table: { readonly up: number; readonly down: number };
  /** An animal's width, in pixels. */
  readonly animal: number;
}
/**
 * Among the puzzles a mallet is one more round thing, and nobody would see it. So each stands on the nearest bare ground
 * to the table, the reader's below it toward a right hand and the other above it on the left: clear of every puzzle, the
 * chairs, the card and the bell.
 */
export function standsAt(around: Around): Readonly<Record<Side, XY>> {
  return {
    near: bareGround(around, 1, 0),
    far: bareGround(around, -1, around.animal * 0.6),
  };
}
function bareGround(
  { frame, whole, slabs, chairs, table }: Around,
  side: 1 | -1,
  over: number,
): XY {
  const { w, h, inset } = frame;
  const mid = toScreen(frame, whole, { x: 0, y: 0 });
  const boxes = slabs.map((slab) => {
    const { x, y, s } = toScreen(frame, whole, slab);
    return { x, y, w: (slab.w * s) / 2, h: (slab.h * s) / 2 };
  });
  const bell = bellAt(frame);
  const seats = [table.up, table.down].map((k) => ({
    r: k * whole.s,
    chairs: chairs.map((chair) => {
      const pose = chairPose(chair, chairs.length, {
        at: [0, 0, 0],
        q: [0, 0, 0, 1],
        k: k * whole.s,
      });
      return {
        x: mid.x + pose.at[0],
        y: mid.y - pose.at[1],
        r: CHAIR_REACH * pose.k,
      };
    }),
  }));
  /** How far its edge is from a point. */
  const off = (x: number, y: number, px: number, py: number): number =>
    Math.hypot(x - px, y - py) - STANDS_PX;
  const isClear = (
    x: number,
    y: number,
    { r, chairs: all }: (typeof seats)[number],
  ): boolean =>
    off(x, y, mid.x, mid.y) >= r + CLEAR &&
    all.every((chair) => off(x, y, chair.x, chair.y) >= chair.r + CLEAR) &&
    off(x, y, bell.x, bell.y - bell.r * 0.5) >= bell.r * 1.4 + 12 &&
    boxes.every(
      (box) =>
        Math.hypot(
          Math.max(0, Math.abs(x - box.x) - box.w),
          Math.max(0, Math.abs(y - box.y) - box.h),
        ) >=
        STANDS_PX + CLEAR,
    );
  let best = { cost: Infinity, x: 0, y: 0 };
  // Clear of the table once that is up as well, where there is ground for that.
  for (const seat of seats) {
    if (best.cost < Infinity) break;
    for (let dy = 0; dy < h; dy += 6)
      for (let dx = 0; dx < w / 2; dx += 6) {
        const cost = Math.hypot(dx, dy) + dx * 0.15;
        if (cost >= best.cost) continue;
        const [x, y] = [mid.x + side * dx, mid.y + side * dy];
        if (
          x > STANDS_PX + 8 &&
          x < w - STANDS_PX - 8 &&
          y > inset.t - 40 + STANDS_PX + over &&
          y > STANDS_PX &&
          y < h - inset.b + 14 - STANDS_PX &&
          isClear(x, y, seat)
        )
          best = { cost, x, y };
      }
  }
  if (best.cost === Infinity) {
    // No bare ground at all: at the foot of the floor, over whatever is there.
    const far = table.down * whole.s * 1.1 + STANDS_PX;
    best = {
      cost: 0,
      x: clamp(mid.x + side * far, STANDS_PX + 8, w - STANDS_PX - 8),
      y: clamp(mid.y + side * far, STANDS_PX + 8, h - STANDS_PX - 8),
    };
  }
  return toFloor(frame, whole, best.x, best.y, GROUND);
}
