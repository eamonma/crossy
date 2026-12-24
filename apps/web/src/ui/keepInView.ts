// How far a list of clues scrolls to follow the chosen clue: only as far as it must, and never so
// little that the clue after it is under the fold, which is the one read next.

/** The air kept past the chosen clue, in points: two rows of one line. */
const AIR = 60;

/** The scroll that has the row at `top`, `height` tall, in a view this tall, and its neighbours. */
export function keepInView(row: {
  readonly top: number;
  readonly height: number;
  readonly view: number;
  readonly scroll: number;
}): number {
  const { top, height, view, scroll } = row;
  const air = Math.max(0, Math.min(AIR, (view - height) / 2));
  const least = top + height + air - view;
  const most = top - air;
  return Math.max(0, Math.min(most, Math.max(least, scroll)));
}
