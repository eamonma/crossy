// Opening a file as a puzzle in the Studio. The bytes are a stranger's: what is read of them is checked by the
// reader of their kind, and the document that comes out is held to the document's own rules before anybody sees
// it. What the Studio has no place for is told, and what came in an ipuz file besides is kept (kept.ts).
import type { KeptFields, Look, StudioDocument } from "@crossy/protocol/studio";
import {
  fromAnswer,
  LOOK_FIELD,
  readIpuz,
  readPuz,
  refusal,
} from "@crossy/puzzle-files";
import type { FileRefusal, PuzzleFile, Room } from "@crossy/puzzle-files";
import { createDocument, cut, derive, LIMITS, validate } from "@crossy/studio";
import { openCrossyFile } from "./crossyFile";
import { presetOf, symmetryOf } from "./guessRules";
import { Keeper, keepFile, printsOf } from "./kept";
import { readAnswers } from "./openAnswers";
import type { HomelessClue } from "./openAnswers";
import { Losses } from "./openLosses";
import type { OpenLosses, Tell } from "./openLosses";
import { fillOf, howWritten, readSquares } from "./openSquares";
import { toFile } from "./toFile";

export interface Opened {
  readonly ok: true;
  readonly document: StudioDocument;
  readonly lost: OpenLosses;
  readonly homeless: readonly HomelessClue[];
}
export type OpenRefusal =
  | FileRefusal
  /** Crossy's own file, from a newer Crossy than this one. */
  | { readonly ok: false; readonly code: "FROM_NEWER_CROSSY" };

/** What the Studio can have, where a room is stricter. */
const STUDIO: Room = {
  maxSide: LIMITS.side,
  bars: true,
  emptySquares: true,
  refuses(squares) {
    if (squares.every((one) => one.kind !== "open"))
      return refusal("DEGENERATE_GRID", "the grid has no open square");
    return squares.some(
      (one) => one.kind === "open" && fillOf(one).length > LONGEST_FILL,
    )
      ? refusal("REBUS_TOO_LONG", "a square has more letters than it can hold")
      : null;
  },
};
const LONGEST_FILL = 10;

/** `newId` gives each clue an id of its own. */
export function openFile(
  bytes: Uint8Array,
  newId: () => string,
): Opened | OpenRefusal {
  const puz = readPuz(bytes, STUDIO);
  if (puz.ok) return toDocument(puz.file, "puz", newId);
  // Anything but this is said of a file that is a .puz.
  if (puz.code !== "VALIDATION") return puz;
  const text = new TextDecoder().decode(bytes);
  const own = openCrossyFile(text);
  if (own !== null)
    return own.ok
      ? { ok: true, document: own.document, lost: new Map(), homeless: [] }
      : own;
  const ipuz = readIpuz(text, STUDIO);
  return ipuz.ok ? toDocument(ipuz.file, "ipuz", newId) : ipuz;
}

function toDocument(
  file: PuzzleFile,
  kind: "puz" | "ipuz",
  newId: () => string,
): Opened | FileRefusal {
  const losses = new Losses();
  const { tell } = losses;
  for (const what of ["numbers", "words"] as const)
    if (file.beyond.has(what)) tell(what);

  const bare = withoutClues(file, tell);
  const { answers, homeless, kept } = readAnswers(file, bare, newId, tell);
  const dressed = withLook({ ...bare, answers }, file, tell);
  if (kind === "puz") tellOfPuz(file, tell);
  const document =
    kind === "puz" ? dressed : withFile(dressed, file, kept, tell);
  // A file that was read and makes no sound puzzle is one nobody should work on.
  if (validate(document).length > 0)
    return refusal("FILE_DAMAGED", "the puzzle breaks a rule of a document");
  return { ok: true, document, lost: losses.inOrder(), homeless };
}

/** The grid and the lines printed with it. The names came in with the file. */
function withoutClues(file: PuzzleFile, tell: Tell): StudioDocument {
  const line = (text: string | null): string => {
    const kept = cut(text ?? "", LIMITS.line);
    if (kept.length < (text ?? "").length) tell("words");
    return kept;
  };
  const byline = line(file.author);
  const copyright = line(file.copyright);
  const editor = line(file.editor);
  const blank = createDocument({
    rows: file.rows,
    cols: file.cols,
    preset: presetOf(file),
    symmetry: symmetryOf(file),
    title: line(file.title),
    byline,
  });
  return {
    ...blank,
    rules: { ...blank.rules, enumerations: file.showsEnumerations },
    grid: { ...blank.grid, squares: readSquares(file) },
    meta: {
      ...blank.meta,
      ...(byline !== "" && { bylineFrom: "file" }),
      ...(editor !== "" && { editor }),
      ...(copyright !== "" && { copyright, copyrightFrom: "file" }),
      ...(file.note !== null && { blurb: cut(file.note, LIMITS.paragraph) }),
      ...(file.date !== null && { date: file.date }),
    },
  };
}

/** A .puz file is made again from nothing, so there is nowhere to keep what else was in one. */
function tellOfPuz(file: PuzzleFile, tell: Tell): void {
  if (file.beyond.has("letters")) tell("letters");
  for (const square of file.squares) {
    const how = howWritten(square);
    if (how !== "plain") tell(how);
  }
}

/** The look the puzzle left the Studio with, if it can still be read. */
function withLook(
  document: StudioDocument,
  { extensions }: PuzzleFile,
  tell: Tell,
): StudioDocument {
  const look = extensions?.[LOOK_FIELD]?.value;
  if (look === undefined) return document;
  const dressed = { ...document, look: look as Look };
  // Held to a limit first, since a look is a stranger's too and what reads one walks all of it.
  let fits = true;
  new Keeper(() => void (fits = false)).takes("", look);
  if (fits && validate(dressed).length === 0) return dressed;
  tell("look");
  return document;
}

/** The rest of an ipuz file, and what the puzzle was when it came in. */
function withFile(
  document: StudioDocument,
  file: PuzzleFile,
  clues: ReadonlyMap<string, KeptFields>,
  tell: Tell,
): StudioDocument {
  const written = new Map(
    file.squares.flatMap((square, i) =>
      square.kind === "open" && howWritten(square) !== "plain"
        ? [[i, square.answers.map(fromAnswer)] as const]
        : [],
    ),
  );
  const kept = keepFile(file, { written, clues }, tell);
  return kept === undefined
    ? document
    : {
        ...document,
        kept: { ...kept, was: printsOf(toFile(document, derive(document))) },
      };
}
