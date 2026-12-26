// What this browser remembers of publishing a puzzle: a press that is not answered yet, and what was
// published last. No letters, clues or titles: a key, the maker's id, numbers, and `printOf`'s short
// string.
export interface SentPress {
  readonly key: string;
  /** Whose press it is. Absent in one written down before this was: whoever can open the puzzle. */
  readonly account?: string;
  readonly revision: number;
  /** `printOf` what was sent. */
  readonly print: string | null;
}
export interface LastPublished {
  readonly number: number;
  readonly print: string;
}
export interface PressStore {
  sent(id: string): SentPress | null;
  keepSent(id: string, press: SentPress): void;
  forget(id: string): void;
  /** What people solve, as this browser last published it. A new title joins the edition there is, so
   * the version kept with that edition would not show it. */
  published(id: string): LastPublished | null;
  keepPublished(id: string, last: LastPublished): void;
}

export function createPressStore(
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null,
): PressStore {
  /** This page's own, for a browser that keeps nothing. */
  const here = new Map<string, unknown>();
  const sentAt = (id: string): string => `crossy-studio-publish:${id}`;
  const lastAt = (id: string): string => `crossy-studio-published:${id}`;
  function read<T>(key: string): T | null {
    if (here.has(key)) return (here.get(key) as T | undefined) ?? null;
    try {
      return JSON.parse(storage?.getItem(key) ?? "null") as T | null;
    } catch {
      return null;
    }
  }
  function keep(key: string, value: unknown): void {
    here.set(key, value);
    try {
      if (value === undefined) storage?.removeItem(key);
      else storage?.setItem(key, JSON.stringify(value));
    } catch {
      // This page still knows.
    }
  }
  return {
    sent: (id) => read<SentPress>(sentAt(id)),
    keepSent: (id, press) => keep(sentAt(id), press),
    forget: (id) => keep(sentAt(id), undefined),
    published: (id) => read<LastPublished>(lastAt(id)),
    keepPublished: (id, last) => keep(lastAt(id), last),
  };
}
