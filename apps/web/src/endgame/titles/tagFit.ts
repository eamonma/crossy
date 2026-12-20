// Where the reveal's name tag stands on the board, from measured sizes, in px. Names are never cut
// short or shrunk: a row while it fits the board, else one to a line at full size (the owner's
// ruling of 2026-12-19, as on iOS and Android), and the tag slides inside the board's edges.

/** Whether a row of names `row` wide (the tag's own padding included) stacks on a board `board`
 * wide: when it is wider. An unmeasured board (0) never stacks. */
export function tagStacks(row: number, board: number): boolean {
  return board > 0 && row > board + 0.01;
}

/** The tag's left edge: centred on its squares at `centre`, slid inside a board `board` wide. */
export function tagLeft(centre: number, width: number, board: number): number {
  return Math.min(Math.max(0, board - width), Math.max(0, centre - width / 2));
}

/** The tag's top: standing `gap` over the row line at `line` (or hanging `gap` under it, `below`),
 * however tall its stack, and never over `ceiling` (the stage's top, from the board's). */
export function tagTop(
  line: number,
  below: boolean,
  height: number,
  gap: number,
  ceiling: number,
): number {
  return below ? line + gap : Math.max(ceiling, line - gap - height);
}

/** Whether a tag `height` tall fits over its squares: standing on the row line under `ceiling`, or
 * hanging from it above `floor` (the band's top). When it does not, its names go in the band, as a
 * title's do whose squares leave the board no room. */
export function tagFits(
  line: number,
  below: boolean,
  height: number,
  gap: number,
  ceiling: number,
  floor: number,
): boolean {
  return below
    ? line + gap + height <= floor + 0.01
    : line - gap - height >= ceiling - 0.01;
}
