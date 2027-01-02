// Taking a puzzle out of the Studio: what each kind of file would be without, said before there is one, and
// the file.
import type { StudioDocument } from "@crossy/protocol/studio";
import { fitsPuz, lostInPuz, writeIpuz, writePuz } from "@crossy/puzzle-files";
import type { PuzLosses } from "@crossy/puzzle-files";
import { derive, isBlank, shownClue } from "@crossy/studio";
import type { PuzzleView } from "@crossy/studio";
import { writeCrossyFile } from "./crossyFile";
import { fileOf } from "./toFile";

export const FILE_KINDS = ["puz", "ipuz", "crossy"] as const;
export type FileKind = (typeof FILE_KINDS)[number];

/** What a maker is told before they choose. */
export interface ExportNews {
  /** What a .puz file has no place for, and how much of it; null when the grid cannot be one. An ipuz file
   * and Crossy's own lose nothing. */
  readonly lostInPuz: PuzLosses | null;
  /** What is the maker's alone and is never in a file for other people: notes, on the puzzle or an answer,
   * and clues no solver would see. Crossy's own file has them. */
  readonly yours: { readonly notes: boolean; readonly clues: number };
  /** What is not done yet. */
  readonly unfinished: { readonly squares: number; readonly clues: number };
}

export function exportNews(
  document: StudioDocument,
  view: PuzzleView = derive(document),
): ExportNews {
  const { numbers, notInGrid } = view;
  const file = fileOf(document, view);
  const waiting = new Set(notInGrid);
  const records = Object.entries(document.answers);
  const spare = records.flatMap(([letters, record]) => {
    const shown = waiting.has(letters) ? undefined : shownClue(record);
    return record.clues.filter((clue) => clue !== shown && !isBlank(clue));
  });
  return {
    lostInPuz: fitsPuz(file) ? lostInPuz(file) : null,
    yours: {
      notes:
        (document.notes ?? "").trim() !== "" ||
        records.some(([, { note }]) => (note ?? "").trim() !== ""),
      clues: spare.length,
    },
    unfinished: {
      squares: numbers.openSquares - numbers.filledSquares,
      clues: numbers.wordCount - numbers.cluedEntries,
    },
  };
}

/** The bytes of a file. For a .puz, the grid has to fit (`ExportNews.lostInPuz`). */
export function writeFile(
  document: StudioDocument,
  kind: FileKind,
  view: PuzzleView = derive(document),
): Uint8Array {
  const utf8 = (text: string) => new TextEncoder().encode(text);
  switch (kind) {
    case "puz":
      return writePuz(fileOf(document, view));
    case "ipuz":
      return utf8(writeIpuz(fileOf(document, view)));
    case "crossy":
      return utf8(writeCrossyFile(document));
  }
}

/** A name every system takes, from the puzzle's title. */
export function fileName(title: string, kind: FileKind): string {
  const name = title
    .replace(/[\p{Cc}\p{Cf}\\/:*?"<>|]+/gu, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s.]+|[\s.]+$/g, "")
    .replace(/^(.{80}).*$/u, "$1")
    .trim();
  return `${name || "crossword"}.${kind}`;
}
