// Where the maker is, as the commands read it: the square, its entry and the one crossing it, or the
// selected area in their place.
import type { ActionContext, EntryView, PuzzleView } from "../contracts";

export interface Where {
  readonly view: PuzzleView;
  readonly square: number;
  readonly is: "black" | "outside" | "empty" | "letter";
  /** The entry the cursor is in: in its direction, or the other when it has none there. */
  readonly entry: EntryView | null;
  readonly crossing: EntryView | null;
  /** The selected area. One square alone is only the cursor's, unless squares are being selected by
   * tapping, when more are to come. */
  readonly area: readonly number[] | null;
}

export function whereIs({ studio }: Pick<ActionContext, "studio">): Where {
  const { view } = studio.read();
  const { cursor, direction, area, selecting } = studio.session.read();
  const { pattern, letters } = view.slices;
  const through = (dir: EntryView["dir"]): EntryView | null =>
    view.entries.find((e) => e.dir === dir && e.squares.includes(cursor)) ??
    null;
  const ahead = through(direction);
  const other = through(direction === "across" ? "down" : "across");
  return {
    view,
    square: cursor,
    is: pattern.blocks.has(cursor)
      ? "black"
      : pattern.voids?.has(cursor) === true
        ? "outside"
        : letters.has(cursor)
          ? "letter"
          : "empty",
    entry: ahead ?? other,
    crossing: ahead === null ? null : other,
    area:
      area !== null && (area.squares.length > 1 || selecting)
        ? area.squares
        : null,
  };
}
