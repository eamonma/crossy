// An entry's name, and the way to go to one.
import { Copy } from "@crossy/copy/studio";
import { entryIn } from "./autofill/entries";
import type { EntryView, Place, PuzzleView, StudioStore } from "./contracts";

type Named = Pick<EntryView, "number" | "dir">;
/** "51 Down". */
export const nameOf = ({ number, dir }: Named): string =>
  Copy.solve.clueName({ number, direction: dir });
/** "51D". */
export const tagOf = ({ number, dir }: Named): string =>
  Copy.solve.clueTag({ number, direction: dir });
/** Names a place by the number it has now. */
export const namer =
  (view: Pick<PuzzleView, "entries">, name: typeof nameOf = nameOf) =>
  (place: Place): string => {
    const entry = entryIn(view, place);
    return entry === undefined ? "" : name(entry);
  };

/** An entry's first empty square, or its first. */
const landingIn = (studio: StudioStore, { squares }: EntryView): number => {
  const { letters } = studio.read().view.slices;
  return squares.find((square) => !letters.has(square)) ?? squares[0]!;
};
/** Select an entry, at its first empty square. */
export const goToEntry = (studio: StudioStore, entry: EntryView): void =>
  studio.session.set({
    cursor: landingIn(studio, entry),
    direction: entry.dir,
    area: null,
  });
/** Going to it would change nothing. */
export function isThere(studio: StudioStore, entry: EntryView): boolean {
  const { cursor, direction, area } = studio.session.read();
  return (
    area === null &&
    direction === entry.dir &&
    cursor === landingIn(studio, entry)
  );
}
