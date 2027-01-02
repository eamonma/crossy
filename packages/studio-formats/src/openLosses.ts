// What opening a file leaves behind, counted as it is found.

/** What the Studio has no place for, in the order it is told. */
export const OPEN_LOSSES = [
  "ways",
  "symbols",
  "letters",
  "numbers",
  "repeats",
  "look",
  "marks",
  "areas",
  "pictures",
  "sounds",
  "difficulty",
  "afterword",
  "words",
  "others",
] as const;
export type OpenLoss = (typeof OPEN_LOSSES)[number];

/** How many squares, clues or things each is about, in the order they are told. */
export type OpenLosses = ReadonlyMap<OpenLoss, number>;

export class Losses {
  private readonly counts = new Map<OpenLoss, number>();
  readonly tell = (what: OpenLoss): void =>
    void this.counts.set(what, (this.counts.get(what) ?? 0) + 1);

  inOrder(): OpenLosses {
    return new Map(
      OPEN_LOSSES.flatMap((what) => {
        const count = this.counts.get(what);
        return count === undefined ? [] : [[what, count] as const];
      }),
    );
  }
}
export type Tell = Losses["tell"];
