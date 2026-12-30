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

/** Select an entry, at its first empty square. */
export function goToEntry(studio: StudioStore, entry: EntryView): void {
  const { letters } = studio.read().view.slices;
  const empty = entry.squares.find((square) => !letters.has(square));
  studio.session.set({
    cursor: empty ?? entry.squares[0]!,
    direction: entry.dir,
    area: null,
  });
}
