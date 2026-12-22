// Words the maker excluded for good, kept on this device (ARCHITECTURE.md, section 6.1).
import type { OwnWords, OwnWordsStore } from "../contracts";
import { createListeners } from "../store/listeners";

const KEY = "crossy-studio-own-words";
const isWord = (word: unknown): word is string =>
  typeof word === "string" && /^[A-Z0-9]+$/.test(word);

export function createOwnWords(
  storage: Pick<Storage, "getItem" | "setItem"> | null,
): OwnWordsStore {
  const listeners = createListeners();
  let now: OwnWords = { excluded: [], revision: 0 };
  try {
    const kept = JSON.parse(
      storage?.getItem(KEY) ?? "null",
    ) as Partial<OwnWords> | null;
    if (Array.isArray(kept?.excluded))
      now = {
        excluded: kept.excluded.filter(isWord).sort(),
        revision: Number.isSafeInteger(kept.revision) ? kept.revision! : 1,
      };
  } catch {
    // Refused or damaged: none.
  }
  function put(excluded: readonly string[]): void {
    now = { excluded, revision: now.revision + 1 };
    try {
      storage?.setItem(KEY, JSON.stringify(now));
    } catch {
      // It holds for as long as the page is open.
    }
    listeners.tell();
  }
  return {
    read: () => now,
    subscribe: listeners.subscribe,
    exclude(word) {
      if (isWord(word) && !now.excluded.includes(word))
        put([...now.excluded, word].sort());
    },
    allow(word) {
      if (now.excluded.includes(word))
        put(now.excluded.filter((w) => w !== word));
    },
  };
}
