// Crossy's own file: the whole document, with everything that is the maker's alone. Its name is for people,
// and what is in it says what it is.
import { PUZZLE_FILE_MAX_BYTES } from "@crossy/protocol";
import type { StudioDocument } from "@crossy/protocol/studio";
import { refusal } from "@crossy/puzzle-files";
import type { FileRefusal } from "@crossy/puzzle-files";
import {
  DocumentUnreadable,
  isShallow,
  migrate,
  SchemaTooNew,
} from "@crossy/studio";

/** The first thing in the file. The document has a schema version of its own. */
const CROSSY_FILE = "crossy-studio-1";
/** A document goes five deep, and what it keeps of a file a little deeper. Past this nothing made one. */
const DEEPEST = 32;

export const writeCrossyFile = (document: StudioDocument): string =>
  JSON.stringify({ file: CROSSY_FILE, document });

type CrossyRead =
  | { readonly ok: true; readonly document: StudioDocument }
  | FileRefusal
  | { readonly ok: false; readonly code: "FROM_NEWER_CROSSY" };

/** The document in the file, or null for a file of another kind. */
export function openCrossyFile(text: string): CrossyRead | null {
  if (!/^\ufeff?\s*\{\s*"file"\s*:\s*"crossy-studio-/.test(text)) return null;
  if (text.length > PUZZLE_FILE_MAX_BYTES)
    return refusal("FILE_TOO_BIG", "the file exceeds the size cap");
  let body: { readonly file?: unknown; readonly document?: unknown };
  try {
    body = JSON.parse(text.replace(/^\ufeff/, "")) as typeof body;
  } catch {
    return refusal("FILE_DAMAGED", "the file is not whole JSON");
  }
  if (body.file !== CROSSY_FILE)
    return { ok: false, code: "FROM_NEWER_CROSSY" };
  if (!isShallow(body.document, DEEPEST))
    return refusal("FILE_DAMAGED", "the document goes deeper than one can");
  try {
    return { ok: true, document: withFileNames(migrate(body.document)) };
  } catch (why) {
    if (why instanceof SchemaTooNew)
      return { ok: false, code: "FROM_NEWER_CROSSY" };
    if (why instanceof DocumentUnreadable)
      return refusal("FILE_DAMAGED", "the document breaks a rule");
    throw why;
  }
}

/** The names on the puzzle came in with a file, whoever's file it is. Nothing in a document says whose. */
function withFileNames(document: StudioDocument): StudioDocument {
  const { meta } = document;
  return {
    ...document,
    meta: {
      ...meta,
      ...(meta.byline !== "" && { bylineFrom: "file" }),
      ...((meta.copyright ?? "") !== "" && { copyrightFrom: "file" }),
    },
  };
}
