// The clue book: clues this maker has used, by answer, offered again when the answer comes back
// (ARCHITECTURE.md, section 6.2). It is kept on this device and sent nowhere. A server's version
// would answer the same calls. In the interface these are "saved clues".
import type { Letters, TextPart } from "@crossy/clues";
import { savedText } from "@crossy/studio-desk";
import type { ClueBook, ClueBookState, SavedClue } from "@crossy/studio-desk";

/** The part of `localStorage` this uses. */
export type KeyValueStorage = Pick<Storage, "getItem" | "setItem">;
const KEY = "crossy-studio-clue-book";

type Clues = Record<Letters, SavedClue[]>;

const isSaved = (value: unknown): value is SavedClue => {
  const clue = value as Partial<SavedClue> | null;
  return (
    typeof clue === "object" &&
    clue !== null &&
    typeof clue.puzzle === "string" &&
    typeof clue.at === "string" &&
    Array.isArray(clue.parts) &&
    clue.parts.every((p) => typeof (p as Partial<TextPart>)?.t === "string")
  );
};

function parse(text: string | null): Clues {
  if (text === null) return {};
  try {
    const saved = JSON.parse(text) as { v?: unknown; clues?: unknown };
    if (saved.v !== 1 || typeof saved.clues !== "object") return {};
    return Object.fromEntries(
      Object.entries(saved.clues ?? {}).flatMap(([letters, list]) => {
        const good = Array.isArray(list) ? list.filter(isSaved) : [];
        return good.length > 0 ? [[letters, good]] : [];
      }),
    );
  } catch {
    return {};
  }
}

function deviceStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // a browser that keeps nothing throws on the name alone
  }
}

export function createClueBook(
  storage: KeyValueStorage | null = deviceStorage(),
): ClueBook {
  const listeners = new Set<() => void>();
  const load = (): Clues | null => {
    try {
      return storage === null ? null : parse(storage.getItem(KEY));
    } catch {
      return null;
    }
  };
  const stateOf = (
    clues: Clues,
    failed: ClueBookState["failed"],
  ): ClueBookState => ({
    clues,
    count: Object.values(clues).reduce((n, list) => n + list.length, 0),
    failed,
  });
  const first = load();
  let state = stateOf(first ?? {}, first === null ? "unavailable" : null);

  function write(change: (clues: Clues) => Clues): boolean {
    // Start from the device, so two tabs add to one book. After a failure this page has more.
    const base = (state.failed === null ? load() : null) ?? { ...state.clues };
    const clues = change(base as Clues);
    let failed: ClueBookState["failed"] = null;
    try {
      if (storage === null) failed = "unavailable";
      else storage.setItem(KEY, JSON.stringify({ v: 1, clues }));
    } catch {
      failed = "full";
    }
    state = stateOf(clues, failed);
    for (const listener of [...listeners]) listener();
    return failed === null;
  }

  const onOtherTab = (event: StorageEvent): void => {
    if (event.key !== KEY && event.key !== null) return;
    state = stateOf(load() ?? {}, null);
    for (const listener of [...listeners]) listener();
  };

  return {
    read: () => state,
    subscribe(listener) {
      if (listeners.size === 0)
        globalThis.window?.addEventListener("storage", onOtherTab);
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0)
          globalThis.window?.removeEventListener("storage", onOtherTab);
      };
    },
    save(letters, clue) {
      const text = savedText(clue.parts);
      if (state.clues[letters]?.some((c) => savedText(c.parts) === text))
        return "known";
      const kept = write((clues) => ({
        ...clues,
        [letters]: [...(clues[letters] ?? []), clue],
      }));
      return kept ? "saved" : "failed";
    },
    remove(letters, index) {
      const text = savedText(state.clues[letters]?.[index]?.parts ?? []);
      write((clues) => {
        const { [letters]: list = [], ...rest } = clues;
        const left = list.filter((c) => savedText(c.parts) !== text);
        return left.length > 0 ? { ...rest, [letters]: left } : rest;
      });
    },
  };
}
