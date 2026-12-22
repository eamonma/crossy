// A puzzle as people would solve it, as one short string, to tell whether that has changed. What is
// private to the maker is not in it, since it is made from what publishing would send: a note, a
// draft or a setting changes nothing here (INV-S12).
import { NotPublishable, canonical, compile, migrate } from "@crossy/studio";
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
    return hash(canonical(compile(migrate(document), view)));
  } catch (error) {
    if (error instanceof NotPublishable) return null;
    throw error;
  }
}

/** cyrb53: 53 bits, enough to tell a puzzle from its own next version. */
function hash(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a =
    Math.imul(a ^ (a >>> 16), 2246822507) ^
    Math.imul(b ^ (b >>> 13), 3266489909);
  b =
    Math.imul(b ^ (b >>> 16), 2246822507) ^
    Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
