// Who may take a puzzle out of a crew (PROTOCOL.md section 12d, "Taking a puzzle out"), pinned by
// vectors/crews/removing.json. The API alone asks: an app reads `canRemovePuzzle`.

export interface RemovingInput {
  readonly you: string;
  /** The people in the crew, those only asked left out. */
  readonly crew: readonly string[];
  readonly startedBy: string;
  /** The crew started it, or was invited while it was being solved. False for one added once it was solved. */
  readonly withCrew: boolean;
  /** Who solved it. Empty before that. */
  readonly solved: readonly string[];
}

/** Everyone who came to a puzzle the crew started agreed to that, so only whoever started it takes it out.
 * One that was added, anybody who was there. */
export function mayRemovePuzzle(given: RemovingInput): boolean {
  const { you, crew, startedBy, withCrew, solved } = given;
  return (
    crew.includes(you) && (withCrew ? startedBy === you : solved.includes(you))
  );
}
