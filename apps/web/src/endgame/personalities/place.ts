// Where the sentence stands in the endgame's column, from the column's own measures (columnGeometry.ts).
// On a desk it goes on from the log: under its last row, Finished board, while the words fit there, and
// higher once they do not, the log stepping away. On a phone the space under the board is too short for
// both, so it takes the column under the titles' row. Longer than its place, it scrolls. Pure.

export interface PlaceInputs {
  readonly phone: boolean;
  /** The column's height, its foot's, and the y of the line the last row stands on. */
  readonly height: number;
  readonly foot: number;
  readonly line: number;
  readonly pitch: number;
  /** The titles' row at a phone column's top, or 0. */
  readonly head: number;
  /** The words' own height. */
  readonly content: number;
}

export interface Place {
  readonly top: number;
  readonly height: number;
  /** It stands over the log, which steps away. */
  readonly covers: boolean;
}

/** The air under the last row, before the words. */
const AIR = 8;

export function placeOf(i: PlaceInputs): Place {
  const end = i.height - i.foot;
  if (i.phone) return { top: i.head, height: end - i.head, covers: true };
  const under = i.line + i.pitch / 2 + AIR;
  const top = Math.min(under, Math.max(i.head, end - i.content));
  return { top, height: end - top, covers: top < under };
}
