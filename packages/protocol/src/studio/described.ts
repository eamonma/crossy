// A described look (PROTOCOL.md section 12c, "Describing a look"): what a look has before it meets a grid. The server
// that draws one is never sent the letters or where the black squares are, so places are said in words here and become
// squares in the browser. `packages/studio` reads one (`readDescribed`) and lays one on a puzzle.
import type { LookPattern, Way } from "../boards";

export interface DescribedLook {
  /** What the pattern is, in one word: Fence. */
  name?: string;
  pattern: LookPattern | null;
  /** The pattern's colors by day, by number. */
  colors: string[];
  /** Open squares in a color of their own while people solve. */
  tints?: DescribedTint[];
  ending?: DescribedEnding;
}

export interface DescribedTint {
  /** `#rrggbb`, by day. */
  color: string;
  where: DescribedPlace;
}
/** `beside` is next to a black square, and `others` every other one. Rows and columns are from 0, and so is a
 * square, `row/col`. An answer is one the maker named. */
export type DescribedPlace =
  | "every"
  | "beside"
  | "others"
  | { rows: number[] }
  | { cols: number[] }
  | { squares: string[] }
  | { answer: string };

/** What happens once the puzzle is solved. */
export interface DescribedEnding {
  /** The background's color by then. */
  ground?: string;
  /** These parts of the pattern go over the open squares too. */
  spread?: { parts: string[]; strength: number };
  tints?: DescribedTint[];
  /** The lights go down. */
  dark?: true;
  /** The letters leave. */
  hidden?: true;
  /** What the letters may light up to spell, the best first. The first that the grid has the letters for is used. */
  lines?: string[];
  /** One after another. Empty is the usual order and times. */
  steps: DescribedStep[];
}
export type DescribedChange =
  "pattern" | "spread" | "tints" | "dark" | "hidden" | "line" | "wait";
export interface DescribedStep {
  what: DescribedChange;
  ms: number;
  way?: Way;
  /** It begins when the one before it does. */
  together?: true;
}
