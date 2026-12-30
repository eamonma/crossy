// What a picture of a solved puzzle is drawn from, and so what a painting thread is sent. INV-6: who placed each square,
// in what order, and where it is black; names, a title, a day. There is no field a letter of the solution could be in.

export interface SharedPerson {
  readonly name: string;
  /** The colour they wore, among the twelve. Null for one who is no longer in the room. */
  readonly slot: number | null;
  /** What they were like, in the catalog's words: "a wanderer". Null where they solved alone, or nothing says. */
  readonly persona: string | null;
}
export interface SharedSolve {
  readonly title: string;
  /** The day, and how long it took where that is known. */
  readonly facts: readonly string[];
  readonly rows: number;
  readonly cols: number;
  /** A row to each, `#` where a square is black. */
  readonly mask: readonly string[];
  /** Everybody who placed a square, in the order of their first. */
  readonly people: readonly SharedPerson[];
  /** Who placed each square: a place in `people`. */
  readonly squares: readonly (number | null)[];
  /** The squares in the order they were placed. Empty for a game with no log. */
  readonly order: readonly number[];
  /** What is written for a name, or a title, that is all in characters no face here has. */
  readonly instead: { readonly name: string; readonly title: string };
}

/**
 * The pictures there are. `wide` is a link's, `tall` is the one the phones send, and the other two are the page's, where
 * the names are real text and not in the picture.
 */
export const SHAPES = {
  wide: [1200, 630],
  tall: [1080, 1920],
  page: [1640, 1040],
  pageTall: [1170, 1680],
} as const satisfies Record<string, readonly [number, number]>;
export type Shape = keyof typeof SHAPES;
/** One picture to draw. On a dark ground everything lies on a dark table. */
export interface Asked {
  readonly solve: SharedSolve;
  readonly shape: Shape;
  readonly dark: boolean;
}
