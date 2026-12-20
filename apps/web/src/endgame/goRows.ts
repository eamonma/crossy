// Story's rows apart from any layout: what each square of a go shows, and how far a row steps back
// from the line. One reader for the phone's word view (textParts.tsx Squares, EndgameColumn.tsx)
// and the party TV's page (party/tv/ScreeningPage.tsx, through the follower), so a go reads the
// same on both; each lays it out at its own size. Pure.
import type { Mark } from "./wordStory";

/** One square of a go, as it is drawn. */
export interface SquareFace {
  readonly k: Mark["k"];
  /** Empty for an empty square; an erased square keeps the letter it lost, struck. */
  readonly letter: string;
  /** Whether a standing letter is right; none for an empty or erased square. */
  readonly right: "true" | "false" | undefined;
  /** Whose colour the square wears: the go's typist, or the writer of a letter it left alone. */
  readonly owner: string;
  /** A right letter this go typed: a wash in the typist's colour. */
  readonly wash: boolean;
  /** A wrong letter this go typed: a ring in the typist's colour. */
  readonly ring: boolean;
  /** A rebus: set a step smaller. */
  readonly long: boolean;
}

/** The squares of a go by `by`, as the word stood after it. */
export function squareFaces(marks: readonly Mark[], by: string): SquareFace[] {
  return marks.map((m): SquareFace => {
    const letter = m.k === "empty" ? "" : m.letter;
    const own = m.k === "typed";
    return {
      k: m.k,
      letter,
      right:
        m.k === "stands" || m.k === "typed"
          ? (String(m.correct) as "true" | "false")
          : undefined,
      owner: m.k === "stands" ? m.by : by,
      wash: own && m.correct,
      ring: own && !m.correct,
      long: letter.length > 1,
    };
  });
}

/** How quiet a row away from the line gets: never faint. */
export const QUIET = 0.42;

/** A row's ink at `distance` from the line: full on it, QUIET from `fade` away, eased between. */
export function inkAt(distance: number, fade: number): number {
  const t = Math.min(1, Math.abs(distance) / fade);
  return 1 - (1 - QUIET) * (t * t * (3 - 2 * t));
}
