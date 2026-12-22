// What the rest of the Studio has found out about the grid's squares: errors, warnings, and how many
// letters still fit each empty one. The board draws these and works none of them out.
import type { GridSlices, Survey } from "../contracts";

export interface BoardMarks {
  /** Squares in something that must be fixed. */
  readonly errors: ReadonlySet<number>;
  /** Squares in something the maker may want to look at. */
  readonly warnings: ReadonlySet<number>;
  /** How many letters still fit an empty square. A square with no count shows none. */
  readonly counts: ReadonlyMap<number, number>;
}

export const NO_MARKS: BoardMarks = {
  errors: new Set(),
  warnings: new Set(),
  counts: new Map(),
};

/** A survey of the fill, as marks: an entry with no words is an error, and every other empty square
 * has a count. */
export function surveyMarks(survey: Survey, slices: GridSlices): BoardMarks {
  const errors = new Set(
    survey.entries
      .filter(({ wordsThatFit }) => wordsThatFit === 0)
      .flatMap(({ squares }) => squares),
  );
  const { blocks, voids } = slices.pattern;
  const counts = new Map<number, number>();
  survey.letters.forEach((letters, square) => {
    const empty =
      !blocks.has(square) &&
      voids?.has(square) !== true &&
      !slices.letters.has(square);
    if (empty && !errors.has(square)) counts.set(square, lettersIn(letters));
  });
  return { errors, warnings: NO_MARKS.warnings, counts };
}

/** How many letters are in a set held as bits, A as bit 0. */
function lettersIn(bits: number): number {
  let count = 0;
  for (let rest = bits; rest !== 0; rest &= rest - 1) count += 1;
  return count;
}
