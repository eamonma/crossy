// A file a maker chose, as a puzzle for the Studio or the reason there is none.
import { Copy } from "@crossy/copy/studio";
import { PUZZLE_FILE_MAX_BYTES } from "@crossy/protocol";
import { apply, LIMITS } from "@crossy/studio";
import { openFile } from "@crossy/studio-formats";
import type {
  HomelessClue,
  OpenLosses,
  OpenRefusal,
} from "@crossy/studio-formats";
import { fileRejection } from "../../newGame/refusals";
import type { StudioDocument } from "../contracts";

const words = Copy.studioFiles.opening;

export type FileOutcome =
  | {
      readonly file: string;
      readonly document: StudioDocument;
      readonly lost: OpenLosses;
      /** Clues that are in the private notes. */
      readonly noted: number;
    }
  | { readonly file: string; readonly why: string };

/** A room has less room than the Studio, so some of what stops a puzzle being added says something else here. */
function sentenceFor(refusal: OpenRefusal): string {
  switch (refusal.code) {
    case "FROM_NEWER_CROSSY":
      return words.newer;
    case "VALIDATION":
    case "DEGENERATE_GRID":
      return words.notAPuzzle;
    case "SOLUTION_MISSING":
      return words.noAnswers;
    case "OVERSIZE_GRID":
      return words.oversizeGrid({ size: LIMITS.side });
    default:
      return fileRejection(refusal.code, { ...refusal.facts });
  }
}

/** Clues without a place, as lines of the maker's private notes. */
const notesOf = (file: string, clues: readonly HomelessClue[]): string =>
  [
    words.notesHead({ file }),
    ...clues.map(
      ({ number, dir, text }) =>
        `${Copy.solve.clueName({ number, direction: dir })}: ${text}`,
    ),
  ].join("\n");

export async function readMakersFile(
  file: File,
  newId: () => string,
): Promise<FileOutcome> {
  const { name } = file;
  if (file.size > PUZZLE_FILE_MAX_BYTES)
    return { file: name, why: fileRejection("FILE_TOO_BIG") };
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return { file: name, why: words.unread };
  }
  const opened = openFile(bytes, newId);
  if (!opened.ok) return { file: name, why: sentenceFor(opened) };
  const { document, lost, homeless } = opened;
  return {
    file: name,
    document:
      homeless.length === 0
        ? document
        : apply(document, { type: "setNotes", notes: notesOf(name, homeless) }),
    lost,
    noted: homeless.length,
  };
}
