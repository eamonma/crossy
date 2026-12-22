// Warnings the maker chose not to see, kept on this device by puzzle. The document has a place for a
// clue's ignored warnings and none yet for the grid's.
import type { IgnoredWarnings } from "../contracts";
import { createListeners } from "../store/listeners";

const keyOf = (puzzleId: string): string => `crossy-studio-ignored:${puzzleId}`;
const NONE: ReadonlySet<string> = new Set();

export function createIgnoredWarnings(
  storage: Pick<Storage, "getItem" | "setItem"> | null,
): IgnoredWarnings {
  const listeners = createListeners();
  const known = new Map<string, ReadonlySet<string>>();
  function read(puzzleId: string): ReadonlySet<string> {
    const there = known.get(puzzleId);
    if (there !== undefined) return there;
    let kept = NONE;
    try {
      const names: unknown = JSON.parse(
        storage?.getItem(keyOf(puzzleId)) ?? "[]",
      );
      if (Array.isArray(names))
        kept = new Set(names.filter((n): n is string => typeof n === "string"));
    } catch {
      // Refused or damaged: every warning shows.
    }
    known.set(puzzleId, kept);
    return kept;
  }
  return {
    read,
    subscribe: listeners.subscribe,
    set(puzzleId, name, ignored) {
      const next = new Set(read(puzzleId));
      if (ignored) next.add(name);
      else next.delete(name);
      known.set(puzzleId, next);
      try {
        storage?.setItem(keyOf(puzzleId), JSON.stringify([...next]));
      } catch {
        // It holds for as long as the page is open.
      }
      listeners.tell();
    },
  };
}
