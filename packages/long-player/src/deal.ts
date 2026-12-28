// Things dealt in their order to a number of places so that the fullest is as little full as it can be: names to
// the arcs round the disc, and words to the lines of a title (vectors/long-player/README.md). Pure.

/** Nearer than this, two ways are as good as each other. */
const SAME = 1e-9;

/**
 * Where each place begins and ends, and how full the fullest is, over one when it does not go in. Of ways that are
 * as good, the one that puts more in the first place where they differ.
 */
export function deal(
  count: number,
  rooms: readonly number[],
  /** How much of a room the things from one to before another take. */
  takes: (from: number, to: number) => number,
  /** The fewest things a place may have. */
  least: 0 | 1,
): {
  readonly full: number;
  readonly places: readonly (readonly [number, number])[];
} | null {
  let best: { full: number; places: [number, number][] } | null = null;
  const go = (
    at: number,
    from: number,
    full: number,
    so: [number, number][],
  ) => {
    if (best !== null && full >= best.full - SAME) return;
    const left = rooms.length - at - 1;
    const room = rooms[at]!;
    const fullest = (to: number): number =>
      Math.max(full, takes(from, to) / room);
    if (left === 0) {
      const all = fullest(count);
      if (best === null || all < best.full - SAME)
        best = { full: all, places: [...so, [from, count]] };
      return;
    }
    for (let to = count - left * least; to >= from + least; to -= 1)
      go(at + 1, to, fullest(to), [...so, [from, to]]);
  };
  if (count >= rooms.length * least) go(0, 0, 0, []);
  return best;
}
