// What a maker would see if a version stood beside the puzzle: squares, clues, the title. What only
// the Studio keeps, such as locks and notes, is not a difference to look at. Pure.
import {
  canonical,
  clueText,
  derive,
  numberAt,
  shownClue,
} from "@crossy/studio";
import { fromFill } from "@crossy/protocol/studio";
import type { Place, Square, StudioDocument } from "../contracts";

export interface ClueDifference {
  readonly place: Place;
  readonly number: number;
  /** Null: no clue. */
  readonly then: string | null;
  readonly now: string | null;
}
interface Line {
  readonly then: string;
  readonly now: string;
}
export interface Differences {
  /** In the version's grid. */
  readonly squares: ReadonlySet<number>;
  /** Entries of the version, in order, whose answer has another clue now. */
  readonly clues: readonly ClueDifference[];
  readonly title: Line | null;
  readonly byline: Line | null;
  /** The grid has another size now. */
  readonly size: boolean;
  /** It is dressed in another way now. */
  readonly look: boolean;
}

/** All of a look that is seen. What the maker calls a thing is not. */
const wears = ({ look }: StudioDocument): string =>
  look === undefined
    ? ""
    : canonical({
        ...look,
        things: look.things.map((thing) => ({ ...thing, name: undefined })),
      });

/** A square as it is drawn. `gray`: a black square that is a suggestion. */
function face(square: Square | undefined, gray: boolean): string {
  if (square?.kind !== "open") return gray ? "gray" : (square?.kind ?? "none");
  return JSON.stringify([
    square.fill === undefined ? null : fromFill(square.fill),
    square.suggested === true,
    square.given === true,
    square.circle === true,
    square.shade ?? null,
    square.barRight === true,
    square.barBelow === true,
  ]);
}

export function differences(
  version: StudioDocument,
  puzzle: StudioDocument,
): Differences {
  const [then, now] = [version.grid, puzzle.grid];
  const [viewThen, viewNow] = [derive(version), derive(puzzle)];
  const squares = new Set<number>();
  then.squares.forEach((square, i) => {
    const [row, col] = [Math.floor(i / then.cols), i % then.cols];
    const at = row < now.rows && col < now.cols ? row * now.cols + col : -1;
    const was = face(square, viewThen.slices.suggestedBlocks.has(i));
    const is = face(now.squares[at], viewNow.slices.suggestedBlocks.has(at));
    if (was !== is) squares.add(i);
  });

  const clueOf = (
    document: StudioDocument,
    { slices }: typeof viewThen,
    letters: string,
  ): string | null => {
    const record = document.answers[letters];
    const clue = record && shownClue(record);
    return clue === undefined
      ? null
      : clueText(clue.parts, (place) => numberAt(slices, place)) || null;
  };
  const clues = viewThen.entries.flatMap((entry): ClueDifference[] => {
    if (entry.letters === null) return [];
    const texts = {
      then: clueOf(version, viewThen, entry.letters),
      now: clueOf(puzzle, viewNow, entry.letters),
    };
    const { dir, row, col, number } = entry;
    return texts.then === texts.now
      ? []
      : [{ place: { dir, row, col }, number, ...texts }];
  });
  const line = (field: "title" | "byline"): Line | null => {
    const texts = { then: version.meta[field], now: puzzle.meta[field] };
    return texts.then === texts.now ? null : texts;
  };
  return {
    squares,
    clues,
    title: line("title"),
    byline: line("byline"),
    size: then.rows !== now.rows || then.cols !== now.cols,
    look: wears(version) !== wears(puzzle),
  };
}
