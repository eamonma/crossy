// The filler's answers in the Studio's words (copy/studioFill.yaml). The filler gives codes and
// places; whoever shows them knows the entries' numbers, so it passes a way to name a place.
import { Copy } from "@crossy/copy/studio";
import type {
  BuildResult,
  Candidate,
  FillResult,
  Place,
  SuggestedFix,
  Trouble,
} from "@crossy/fill";
import type { FillErrorCode } from "../contracts/fill";

/** "51 Down", from the numbers the grid has now. */
export type NameEntry = (place: Place) => string;

const copy = Copy.studioFill;

/** What was filled, and what to do with it while any of it is still a suggestion. */
export const filledText = (filled: string, toAccept: boolean): string =>
  toAccept ? `${filled} ${copy.ending.filledNext}` : filled;

/** How autofill ended. `toAccept`: something it put in is still a suggestion. */
export function endingText(
  result: FillResult,
  nameEntry: NameEntry,
  toAccept: boolean,
): string {
  const { filled, entries, squares } = result;
  switch (result.ending) {
    case "filled":
      return squares.length
        ? filledText(copy.ending.filled({ count: squares.length }), toAccept)
        : copy.ending.nothingToFill;
    case "cannotBeFilled":
      return result.trouble
        ? troubleText(result.trouble, nameEntry)
        : copy.ending.cannotBeFilled;
    case "ranOutOfTime":
      return copy.ending.ranOutOfTime({ filled, entries });
    case "stopped":
      return copy.ending.stopped({ filled, entries });
  }
}

/** Why a grid can't be filled. */
export function troubleText(trouble: Trouble, nameEntry: NameEntry): string {
  switch (trouble.kind) {
    case "noWords":
      // The word list starts at three letters, so no letter would help.
      if (trouble.letters.length < 3)
        return copy.trouble.twoLetters({ entry: nameEntry(trouble.entry) });
      return copy.trouble.noWords({
        entry: nameEntry(trouble.entry),
        letters: trouble.letters,
      });
    case "crossing":
      return copy.trouble.crossing({
        entry: nameEntry(trouble.entries[0]),
        crossing: nameEntry(trouble.entries[1]),
      });
    case "repeated":
      return copy.trouble.repeated({
        word: trouble.word,
        entry: nameEntry(trouble.entries[1]),
        other: nameEntry(trouble.entries[0]),
      });
    case "tried":
      return copy.ending.cannotBeFilled;
  }
}

/** The action, then what it fixes. What it costs the maker is the caller's to add. */
export function fixText(
  fix: SuggestedFix,
  nameEntry: NameEntry,
  letterAt: (square: number) => string,
): string {
  const entry = fix.entry ? nameEntry(fix.entry) : "";
  const count = fix.squares.length;
  const action = {
    clearEntry: () => copy.fix.clearEntry({ word: fix.word ?? "" }),
    clearSquare: () =>
      copy.fix.clearSquare({ letter: letterAt(fix.squares[0]!), entry }),
    clearArea: () => copy.fix.clearArea({ entry }),
    clearSuggestions: () => copy.fix.clearSuggestions,
    addBlackSquares: () => copy.fix.addBlackSquares({ count, entry }),
    removeBlackSquares: () => copy.fix.removeBlackSquares({ count, entry }),
    lowerMinScore: () => copy.fix.lowerMinScore({ score: fix.minScore ?? 0 }),
  }[fix.change]();
  if (fix.works === "yes") return `${action} ${copy.fix.works}`;
  if (!fix.frees || !fix.wordsThatFit) return action;
  return `${action} ${copy.fix.wordsThatFit({
    count: fix.wordsThatFit,
    entry: nameEntry(fix.frees),
  })}`;
}

/** No grid was found, and there was something in the grid that had to stay. */
function aroundText({
  blockedBy,
  ending,
  fitsWith,
  symmetry,
}: BuildResult): string {
  const { build, symmetryName } = copy;
  const { around } = build;
  const other =
    fitsWith && around.fitWith({ symmetry: symmetryName[fitsWith] });
  if (ending === "ranOutOfTime")
    return other === undefined
      ? around.ranOutOfTime
      : `${build.notFoundWithSymmetry({ symmetry: symmetryName[symmetry] })} ${other}`;
  const [named, plain, next] =
    blockedBy === "blackSquares"
      ? [
          around.blackSquaresWithSymmetry,
          around.blackSquares,
          around.removeBlackSquare,
        ]
      : blockedBy === "fixedSquares"
        ? [around.standsWithSymmetry, around.stands, around.clearSome]
        : [around.entriesWithSymmetry, around.entries, around.removeEntry];
  const says =
    symmetry === "none" ? plain : named({ symmetry: symmetryName[symmetry] });
  return `${says} ${other ?? next}`;
}

/** How building around theme entries ended. A symmetry that will not hold them is named, and one
 * that will when the filler found one. */
export function buildText(result: BuildResult, toAccept: boolean): string {
  const { ending, fitsWith, fixed } = result;
  if (fixed && (ending === "cannotBeFilled" || ending === "ranOutOfTime"))
    return aroundText(result);
  const symmetry = copy.symmetryName[result.symmetry];
  const other =
    fitsWith === undefined
      ? null
      : copy.build.fitWith({ symmetry: copy.symmetryName[fitsWith] });
  switch (result.ending) {
    case "cannotBeFilled":
      return result.symmetry === "none"
        ? copy.build.cannotBeFilled
        : `${copy.build.cannotWithSymmetry({ symmetry })} ${other ?? copy.build.changeEntries}`;
    case "ranOutOfTime":
      return other === null || result.symmetry === "none"
        ? copy.build.ranOutOfTime
        : `${copy.build.notFoundWithSymmetry({ symmetry })} ${other}`;
    case "filled":
      return filledText(copy.build.filled, toAccept);
    case "stopped":
      return copy.build.stopped;
  }
}

export const errorText = (code: FillErrorCode): string =>
  code === "badRequest" ? copy.error.unavailable : copy.error[code];

const { fill } = Copy.studioWords;

/** What a word does to the entries that cross it. */
export function noteOf(
  { works, leaves, stuck, trouble }: Candidate,
  nameEntry: NameEntry,
): string {
  if (works === "no") {
    if (trouble?.kind === "repeated")
      return fill.repeated({ word: trouble.word });
    if (trouble?.kind === "tried" || stuck === undefined)
      return fill.doesNotWork;
    return fill.stuck({ entry: nameEntry(stuck) });
  }
  if (leaves === undefined) return "";
  const entry = nameEntry(leaves.entry);
  return leaves.only !== null
    ? fill.leavesOnly({ entry, word: leaves.only })
    : fill.leaves({ entry, count: leaves.words });
}
