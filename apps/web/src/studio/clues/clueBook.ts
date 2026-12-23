// The clue book: clues this maker has used, by answer, offered again when the answer comes back
// (ARCHITECTURE.md, section 6.2). It is kept on this device and sent nowhere. A server's version
// would answer the same calls. In the interface these are "saved clues".
import { plainText } from "@crossy/clues";
import type { AnswerRecord, Letters, TextPart } from "@crossy/clues";

export interface SavedClue {
  /** Styled text. A reference is kept as words: a number means nothing in the next puzzle. */
  readonly parts: readonly TextPart[];
  /** The puzzle it was written for; empty when that had no title. */
  readonly puzzle: string;
  /** The day it was saved, as an ISO date. */
  readonly at: string;
}
export interface ClueBookState {
  readonly clues: Readonly<Record<Letters, readonly SavedClue[]>>;
  readonly count: number;
  /** Why the device is not keeping them. They last only while the page is open. */
  readonly failed: "full" | "unavailable" | null;
}
export interface ClueBook {
  read(): ClueBookState;
  subscribe(listener: () => void): () => void;
  save(letters: Letters, clue: SavedClue): "saved" | "known" | "failed";
  remove(letters: Letters, index: number): void;
}

/** The part of `localStorage` this uses. */
export type KeyValueStorage = Pick<Storage, "getItem" | "setItem">;
const KEY = "crossy-studio-clue-book";

const textOf = (parts: readonly TextPart[]): string =>
  plainText([...parts], () => undefined);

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
      const text = textOf(clue.parts);
      if (state.clues[letters]?.some((c) => textOf(c.parts) === text))
        return "known";
      const kept = write((clues) => ({
        ...clues,
        [letters]: [...(clues[letters] ?? []), clue],
      }));
      return kept ? "saved" : "failed";
    },
    remove(letters, index) {
      const text = textOf(state.clues[letters]?.[index]?.parts ?? []);
      write((clues) => {
        const { [letters]: list = [], ...rest } = clues;
        const left = list.filter((c) => textOf(c.parts) !== text);
        return left.length > 0 ? { ...rest, [letters]: left } : rest;
      });
    },
  };
}

/** Saved clues for an answer, newest first, without the ones it already has. */
export function offersFrom(
  book: ClueBookState,
  letters: Letters,
  record: AnswerRecord | undefined,
): readonly SavedClue[] {
  const have = new Set(
    record?.clues.map((c) => plainText(c.parts, () => undefined).trim()),
  );
  const saved = Object.hasOwn(book.clues, letters) ? book.clues[letters]! : [];
  return saved.filter((c) => !have.has(textOf(c.parts).trim())).toReversed();
}
