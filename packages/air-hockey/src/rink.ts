import { NUMBERS } from "./numbers";
import { minus, plus, xy } from "./xy";
import type { XY } from "./xy";

const { rink: R, glass: G, mallet: M } = NUMBERS;

export type Side = "near" | "far";

/** The rink: one size for every screen and every crew, as two people have to be in the same one. */
export const Rink = {
  step: 1 / NUMBERS.steps,
  middle: xy(R.halfWidth, R.halfLength),
  top: 0,
  bottom: 2 * R.halfLength,
  mouth: 2 * R.halfWidth * R.gap,
  /** How much faster everything goes than on the ice it was tuned on, so that a shot takes as long to get there. */
  pace: R.halfLength / R.tuned,

  /** How far a point is outside the wall, less than nothing for one inside, and the way out. */
  wall(p: XY): { readonly out: number; readonly way: XY } {
    const d = minus(p, Rink.middle);
    const [sx, sy] = [d.x < 0 ? -1 : 1, d.y < 0 ? -1 : 1];
    const qx = Math.abs(d.x) - (R.halfWidth - R.corner);
    const qy = Math.abs(d.y) - (R.halfLength - R.corner);
    if (qx > 0 && qy > 0) {
      const far = Math.sqrt(qx * qx + qy * qy);
      return { out: far - R.corner, way: xy((sx * qx) / far, (sy * qy) / far) };
    }
    return qx > qy
      ? { out: qx - R.corner, way: xy(sx, 0) }
      : { out: qy - R.corner, way: xy(0, sy) };
  },
  /** In front of a goal there is no wall. */
  isOpen(p: XY): boolean {
    return (
      Math.abs(p.x - Rink.middle.x) < Rink.mouth / 2 &&
      Math.abs(p.y - Rink.middle.y) > R.halfLength - R.open
    );
  },
  posts: [-1, 1].flatMap((x) =>
    [0, 2 * R.halfLength].map((y) =>
      xy(R.halfWidth + x * R.halfWidth * R.gap, y),
    ),
  ),
  /** The nearest a mallet can be to a point: in its own half, a glass's radius from the line, and inside the wall. */
  keep(p: XY, side: Side): XY {
    const line =
      Rink.middle.y + (side === "near" ? 1 : -1) * (M.radius + G.radius);
    let at = p;
    for (let k = 0; k < 4; k++) {
      if (side === "near" ? at.y < line : at.y > line) at = xy(at.x, line);
      const { out, way } = Rink.wall(at);
      if (out + M.radius > 0) at = plus(at, way, -(out + M.radius));
    }
    return at;
  },
  serve(side: Side): XY {
    return plus(Rink.middle, xy(0, side === "near" ? R.serve : -R.serve));
  },
};

/** How far apart their middles are when a glass and a mallet touch. */
export const reach = G.radius + M.radius;
