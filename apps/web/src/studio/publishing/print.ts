// A puzzle as people would solve it, as one short string, to tell whether that has changed. What is
// private to the maker is not in it, since it is made from what publishing would send: a note, a
// draft or a setting changes nothing here (INV-S12).
import { compile, fingerprint, migrate, NotPublishable } from "@crossy/studio";
import type { PuzzleView, StudioDocument } from "../contracts";

/** Once for each version of the puzzle, however many places ask. */
const known = new WeakMap<StudioDocument, string | null>();
/** Null when the puzzle has errors, so there is nothing people would solve. */
export function printOf(
  document: StudioDocument,
  view?: PuzzleView,
): string | null {
  let print = known.get(document);
  if (print === undefined) {
    print = made(document, view);
    known.set(document, print);
  }
  return print;
}
function made(document: StudioDocument, view?: PuzzleView): string | null {
  try {
    return fingerprint(compile(migrate(document), view));
  } catch (error) {
    if (error instanceof NotPublishable) return null;
    throw error;
  }
}
