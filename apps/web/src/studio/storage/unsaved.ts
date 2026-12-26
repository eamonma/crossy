// The last change before a page closes. A save takes a moment, and a page that is leaving may not
// get one, so what is not saved is written down at once, in storage that does not wait. The next
// time the puzzle opens it is taken up again, or kept as a puzzle of its own if the puzzle was saved
// since.
import type { StudioDocument } from "../contracts";

const keyOf = (id: string): string => `crossy-studio-unsaved:${id}`;

export interface Unsaved {
  /** The save it came after. Two when one was on its way as the page closed. */
  readonly after: readonly number[];
  readonly document: StudioDocument;
}
export interface UnsavedStore {
  keep(id: string, unsaved: Unsaved): void;
  /** The document is as it was written: bring it to today's shape before use. */
  read(id: string): Unsaved | null;
  forget(id: string): void;
}

export function createUnsavedStore(
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null,
): UnsavedStore {
  const attempt = <T>(work: () => T): T | null => {
    try {
      return work();
    } catch {
      return null; // Refused, full or damaged: nothing more can be done on the way out.
    }
  };
  return {
    keep: (id, unsaved) =>
      void attempt(() => storage?.setItem(keyOf(id), JSON.stringify(unsaved))),
    read(id) {
      const left = attempt(
        () =>
          JSON.parse(
            storage?.getItem(keyOf(id)) ?? "null",
          ) as Partial<Unsaved> | null,
      );
      return Array.isArray(left?.after) ? (left as Unsaved) : null;
    },
    forget: (id) => void attempt(() => storage?.removeItem(keyOf(id))),
  };
}
