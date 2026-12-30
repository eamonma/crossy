// Which puzzles have had a search. The first one plays by itself, once, so the device remembers.
import type { KeyValues } from "../contracts";

export interface SearchedPuzzles {
  has(id: string): boolean;
  add(id: string): void;
}

const KEY = "crossy-studio-searched";
const MOST = 500;

export function createSearchedPuzzles(
  storage: KeyValues | null,
): SearchedPuzzles {
  let ids: string[] = [];
  try {
    const kept: unknown = JSON.parse(storage?.getItem(KEY) ?? "[]");
    if (Array.isArray(kept))
      ids = kept.filter((id): id is string => typeof id === "string");
  } catch {
    // Refused or damaged: every puzzle is new again.
  }
  return {
    has: (id) => ids.includes(id),
    add(id) {
      if (ids.includes(id)) return;
      ids = [...ids, id].slice(-MOST);
      try {
        storage?.setItem(KEY, JSON.stringify(ids));
      } catch {
        // It holds for as long as the page is open.
      }
    },
  };
}
