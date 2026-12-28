// How large the things on the floor are. A place, the unit everything there is measured in, is as wide as a
// daily puzzle.

/** Squares of a crossword to a place. */
export const SQUARES = 15;
/** A slab's thickness. */
export const THICK = 0.075;
/** From the floor's middle to where the first slab may lie: the table keeps eleven squares to itself. */
export const TABLE_ROOM = 11.5 / SQUARES;
/** From the table's middle to the back of a chair pulled up to it, in the table's own radii. */
export const CHAIRS_REACH = 1.54;
