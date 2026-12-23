// The wall the camera moves along: every picture, in rows, at about the size it was painted. The first two
// rows, the last two and the ends of each are others over again, so there is something all round wherever
// the camera stands.
import { PICTURES } from "../kit/pictures";
import type { PictureName } from "../kit/pictures";

/** Rows of pictures that were painted about as tall as each other, so none is blown up to fit its row. */
const ROWS: readonly (readonly [tall: number, ...PictureName[]])[] = [
  [280, "muse", "strongman", "singer", "shuttle", "cherub", "lawyer"],
  [420, "king", "sun", "fork", "octopus", "astronaut", "marlin"],
  [290, "jury", "lid", "judge", "lobster", "books", "fountain", "cart"],
];
const GAP = 34;

export interface Hung {
  readonly of: PictureName;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** Hung a second time. The camera never stands before it. */
  readonly again: boolean;
}
const AROUND = [ROWS[1]!, ROWS[2]!, ...ROWS, ROWS[0]!, ROWS[1]!];
const rows = AROUND.map(([tall, ...names], row) => {
  let x = 0;
  // A row begins with its own end, and ends with its beginning.
  const all = [...names.slice(-2), ...names, ...names.slice(0, 2)];
  const hung = all.map((of, i) => {
    const { w, h } = PICTURES[of];
    const wide = Math.round((w * tall) / h);
    const again =
      row < 2 || row >= AROUND.length - 2 || i < 2 || i >= names.length + 2;
    const at = { of, x, w: wide, h: tall, again };
    x += wide + GAP;
    return at;
  });
  return { hung, tall, wide: x - GAP };
});
const WIDE = Math.max(...rows.map(({ wide }) => wide));
export const WALL: readonly Hung[] = rows.flatMap(({ hung, wide }, i) => {
  const y = rows.slice(0, i).reduce((sum, row) => sum + row.tall + GAP, 0);
  // Each row hangs in the middle.
  return hung.map((one) => ({ ...one, x: one.x + (WIDE - wide) / 2, y }));
});
export const SIZE = {
  w: WIDE,
  h: rows.reduce((sum, { tall }) => sum + tall + GAP, -GAP),
};

/** Where the camera stands for a picture. */
export interface Shot {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}
/** Past this a painted picture goes soft. */
const NEAREST = 1.45;
/** The room there is beside the board on a desk. */
const ROOM = { w: 640, h: 470 };
export function shotOf(of: PictureName): Shot {
  const { x, y, w, h } = WALL.find((one) => one.of === of && !one.again)!;
  const most = (NEAREST * PICTURES[of].w) / w;
  return {
    x: x + w / 2,
    y: y + h / 2,
    zoom: Math.min(most, Math.max(ROOM.w / w, ROOM.h / h)),
  };
}

/** How far the page goes from where a shot lands on it, on the wall at a zoom of 1 (camera.css, `--at-x`,
 * `--at-y` and `--near`). On a phone the board hides all but a strip. */
export interface View {
  readonly left: number;
  readonly right: number;
  readonly up: number;
  readonly down: number;
}
export function viewOf(wide: number, tall: number): View {
  return wide < 768
    ? { left: wide * 1.2, right: wide * 1.2, up: 340, down: 560 }
    : {
        left: wide * 0.76,
        right: wide * 0.56,
        up: tall * 0.44,
        down: tall * 0.64,
      };
}

/** And round the middle of the page, where the wall is behind the asking. */
export function roundOf(wide: number, tall: number): View {
  const near = wide < 768 ? 0.72 : 1;
  const [across, over] = [(wide * 0.52) / near, (tall * 0.52) / near];
  return { left: across, right: across, up: over, down: over };
}

/** The pictures in view from there. The rest need not load yet. */
export function seenFrom(
  { x, y, zoom }: Shot,
  { left, right, up, down }: View,
): PictureName[] {
  const near = WALL.filter(
    (one) =>
      one.x < x + right / zoom &&
      one.x + one.w > x - left / zoom &&
      one.y < y + down / zoom &&
      one.y + one.h > y - up / zoom,
  ).map(({ of }) => of);
  return [...new Set(near)];
}
