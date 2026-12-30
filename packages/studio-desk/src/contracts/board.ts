/** What the rest of the Studio has found out about the grid's squares. The board draws it. */
export interface BoardMarks {
  /** Squares in something that must be fixed. */
  readonly errors: ReadonlySet<number>;
  /** Squares in something the maker may want to look at. */
  readonly warnings: ReadonlySet<number>;
  /** How many letters still fit an empty square. A square with no count shows none. */
  readonly counts: ReadonlyMap<number, number>;
  /** In Review alone: squares an error is about. An edge, so the ground under it still shows. */
  readonly wrong?: ReadonlySet<number>;
  /** In Review alone: squares still empty, and where an entry that needs a clue starts. */
  readonly unfinished?: ReadonlySet<number>;
  /** Squares of a version that are not so in the puzzle now. */
  readonly changed?: ReadonlySet<number>;
}
