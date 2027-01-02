// How a maker dresses a puzzle, as it is saved (design/studio/ARCHITECTURE.md, section 3.8): what there is to see,
// and the boards it is seen on, from the one people solve to the one the puzzle ends with. A drawing is kept by its
// name, and a pattern as what is drawn on one square, so both follow the grid. packages/studio holds the rules and makes it into the strip of
// boards that is published (PROTOCOL.md section 12, "A strip of boards").
import type { ArtFrame } from "../art";
import type { Colors, LookPattern, Part, Way } from "../boards";

export type {
  LookPattern,
  PatternEdge,
  PatternMark,
  PatternPart,
} from "../boards";

export interface Look {
  /** The ready-made look it wears, by name. What came with that look says so (`LookThing.look`). */
  wears?: string;
  /** The first lies lowest. */
  things: LookThing[];
  /** Two or more. People solve on the first, and the puzzle ends on the last. */
  boards: LookBoard[];
}

export interface LookThing {
  id: string;
  /** One of Crossy's drawings by its name, such as `river`; `squares`: squares colored by hand; or `pattern`. */
  drawn: string;
  /** What is drawn on each square, for a `pattern` alone. Its colors are `{thing}/colors`, by number. */
  pattern?: LookPattern;
  /** It came with the look, and goes when another is picked. */
  look?: true;
  /** What the maker calls it, where that is not its own name. */
  name?: string;
}

/**
 * A board says only what is different on it. Everything else is as on the board before.
 *
 * `own` is what it looks like, one key for each thing it changes, and each holds until a later board changes the
 * same one: `{thing}/shown`, `state`, `strength`, `colors` or `frame`, `{thing}/open/{row}/{col}` or
 * `{thing}/black/{row}/{col}` for one colored square, and `board/dark`, `board/hidden` or `board/lit`.
 *
 * `comes` is how and when those changes happen on the way here, and holds for this board alone: `{thing}/way`,
 * `{thing}/when`, `{thing}/moves`, and `when` of each of the board's three.
 */
export interface LookBoard {
  id: string;
  /** How long it takes to come, where the maker has said. In ms, as `hold` is. */
  ms?: number;
  /** How long it then stays. */
  hold?: number;
  own?: Record<string, LookValue>;
  /** Which keys of `own` that are the board's, such as `board/dark`, came with the look, and go when another is picked.
   * A maker who sets one by hand has it for their own. */
  came?: string[];
  comes?: Record<string, Way | Part>;
}

/** The letters that shine: a line, looked for in the grid, or squares in their order, each as `row/col`. */
export type LitLetters = (
  { line: string; squares?: never } | { squares: string[]; line?: never }
) & {
  /** Only so many of them, from the first. */
  upTo?: number;
};

/** A share from 0 to 1, a name for colors or one `#rrggbb`, whether letters are hidden, or null for none. */
export type LookValue =
  number | string | boolean | null | Colors | ArtFrame | LitLetters;
