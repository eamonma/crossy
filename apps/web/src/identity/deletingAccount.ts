// Accounts whose deletion was asked for on this device. The mark goes up before the request, so
// whatever sends an account's data by itself can stop first, and it stays up when the request fails,
// since a deletion that failed may have partly happened. Two things take it down: an answer that
// says the request was never accepted, and that account signing in afresh. It holds the account's id
// and nothing more, and marks that account alone. Other tabs of the browser see it too.
import type { Identity } from "./types";

const PREFIX = "crossy:deleting-account:";

export interface DeletingAccounts {
  mark(userId: string): void;
  unmark(userId: string): void;
  has(userId: string): boolean;
  /** Told when any account is marked or unmarked, in any tab. */
  subscribe(listener: () => void): () => void;
  clearOnSignIn(identity: Pick<Identity, "getSession" | "onChange">): void;
}

export function createDeletingAccounts(
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null,
): DeletingAccounts {
  /** This page's own marks: a browser may keep nothing. */
  const marked = new Set<string>();
  const listeners = new Set<() => void>();
  const attempt = <T>(work: () => T): T | null => {
    try {
      return work();
    } catch {
      return null;
    }
  };
  const tell = (): void => listeners.forEach((listener) => listener());
  if (typeof window !== "undefined")
    window.addEventListener("storage", ({ key, newValue }) => {
      if (key === null || !key.startsWith(PREFIX)) return;
      if (newValue === null) marked.delete(key.slice(PREFIX.length));
      tell();
    });

  const has = (userId: string): boolean =>
    marked.has(userId) ||
    (attempt(() => storage?.getItem(PREFIX + userId)) ?? null) !== null;
  const unmark = (userId: string): void => {
    marked.delete(userId);
    attempt(() => storage?.removeItem(PREFIX + userId));
    tell();
  };
  return {
    mark(userId) {
      marked.add(userId);
      attempt(() => storage?.setItem(PREFIX + userId, "1"));
      tell();
    },
    unmark,
    has,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    clearOnSignIn(identity) {
      let before = identity.getSession();
      identity.onChange((session, cause) => {
        // A vendor can say "signed in" again for a session that never ended.
        const fresh = before === null && cause === "signed_in";
        before = session;
        if (fresh && session !== null && has(session.userId))
          unmark(session.userId);
      });
    },
  };
}

const browserStorage = (): Storage | null => {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
};
/** This browser's. */
export const deletingAccounts = createDeletingAccounts(browserStorage());
