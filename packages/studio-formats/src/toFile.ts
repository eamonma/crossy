// A maker's puzzle as a file says one: everything a solver would see, and nothing that is the maker's alone.
import { numberLookup, runsOf, tidyParts } from "@crossy/clues";
import { fromFill } from "@crossy/protocol/studio";
import type { Look, Square, StudioDocument } from "@crossy/protocol/studio";
import { LOOK_FIELD, toAnswer, writeClueRuns } from "@crossy/puzzle-files";
import type { FileEntry, FileSquare, PuzzleFile } from "@crossy/puzzle-files";
import { countOf, shownClue } from "@crossy/studio";
import type { EntryView, PuzzleView } from "@crossy/studio";
import { withKept } from "./kept";
import { toFileShade } from "./shades";

/** The fields of an ipuz file a look goes with: it is colors on squares, and a line looked for in the letters. */
const LOOK_GOES_WITH = "dimensions,puzzle,solution";

function toFileSquare(square: Square): FileSquare {
  if (square.kind !== "open") return { kind: square.kind };
  const { fill, circle, shade, given, barRight, barBelow } = square;
  return {
    kind: "open",
    answers: fill === undefined ? [] : [toAnswer(fromFill(fill))],
    ...(circle && { circle }),
    ...(shade !== undefined && { shade: toFileShade(shade) }),
    ...(given && { given }),
    ...(barRight && { barRight }),
    ...(barBelow && { barBelow }),
  };
}

/** The look without what its maker calls the things in it. */
const withoutNames = (look: Look): Look => ({
  ...look,
  things: look.things.map(({ id, drawn, look: came }) => ({
    id,
    drawn,
    ...(came && { look: came }),
  })),
});

const orNull = (text: string | undefined): string | null =>
  text?.trim() || null;

/** The puzzle by itself. A file has more in it where the puzzle came from one (`fileOf`). */
export function toFile(
  document: StudioDocument,
  { entries }: PuzzleView,
): PuzzleFile {
  const { grid, answers, meta, rules, look } = document;
  const numbers = numberLookup(entries);
  const toEntry = (entry: EntryView): FileEntry => {
    const record = entry.letters === null ? undefined : answers[entry.letters];
    const clue = record && shownClue(record);
    const { answer, explanation } = record ?? {};
    const enumeration =
      record !== undefined && (rules.enumerations || record.enumeration)
        ? countOf(record)
        : undefined;
    return {
      number: entry.number,
      squares: entry.squares,
      clue: clue ? writeClueRuns(runsOf(tidyParts(clue.parts), numbers)) : "",
      ...(enumeration !== undefined && { enumeration }),
      ...(answer !== undefined && { answer: toAnswer(answer) }),
      ...(explanation !== undefined && { explanation: toAnswer(explanation) }),
    };
  };
  return {
    rows: grid.rows,
    cols: grid.cols,
    squares: grid.squares.map(toFileSquare),
    across: entries.filter(({ dir }) => dir === "across").map(toEntry),
    down: entries.filter(({ dir }) => dir === "down").map(toEntry),
    showsEnumerations: rules.enumerations,
    title: orNull(meta.title),
    author: orNull(meta.byline),
    copyright: orNull(meta.copyright),
    note: orNull(meta.blurb),
    publisher: null,
    editor: orNull(meta.editor),
    date: orNull(meta.date),
    beyond: new Set(),
    ...(look !== undefined && {
      extensions: {
        [LOOK_FIELD]: { value: withoutNames(look), goesWith: LOOK_GOES_WITH },
      },
    }),
  };
}

/** The puzzle, and what the file it was opened from had besides. */
export const fileOf = (
  document: StudioDocument,
  view: PuzzleView,
): PuzzleFile => {
  const entries = new Map(
    view.entries.map((entry) => [`${entry.dir} ${entry.number}`, entry]),
  );
  return withKept(
    toFile(document, view),
    document,
    ({ dir, number }) => entries.get(`${dir} ${number}`)?.clue?.id,
  );
};
