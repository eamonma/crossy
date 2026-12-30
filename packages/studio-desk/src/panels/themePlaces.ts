// Where a theme entry could go in the grid as it is. Pure.
import { otherWords } from "../autofill/entries";
import type { EntryView, PuzzleView } from "../contracts";

export interface ThemePlace {
  readonly entry: EntryView;
  /** Letters it would take the place of: suggestions, never the maker's own. */
  readonly replaces: number;
}

/** Entries of its length that hold nothing of the maker's it disagrees with, the emptiest last to
 * be asked about: letters that already agree are the best sign of a place. */
export function placesFor(letters: string, view: PuzzleView): ThemePlace[] {
  const { slices } = view;
  const places = view.entries.flatMap(
    (entry): (ThemePlace & { agrees: number })[] => {
      if (entry.squares.length !== letters.length || entry.locked) return [];
      if (entry.letters !== null && entry.themeEntry) return [];
      let replaces = 0;
      let agrees = 0;
      const open = new Set(otherWords(view, entry).without);
      for (const [i, square] of entry.squares.entries()) {
        const there = slices.letters.get(square);
        if (there === undefined) continue;
        if (there === letters[i]) agrees += 1;
        else if (slices.suggested.has(square) && open.has(square))
          replaces += 1;
        else return [];
      }
      return [{ entry, replaces, agrees }];
    },
  );
  return places
    .sort((a, b) => b.agrees - a.agrees || a.replaces - b.replaces)
    .map(({ entry, replaces }) => ({ entry, replaces }));
}
