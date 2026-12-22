// Accounts whose deletion was asked for on this device. The mark goes up before the request, so
// whatever sends an account's data by itself can stop first, and it stays up when the request fails,
// since a deletion that failed may have partly happened. Two things take it down: an answer that
// says the request was never accepted, and that account signing in afresh. It holds the account's id
// and nothing more, and marks that account alone. Other tabs of the browser see it too.
import type { Identity, IdentitySession } from "./types";

const PREFIX = "crossy:deleting-account:";
/** Whether the account has been signed out here since. If so, a session of its own is a fresh one.
 * The port's `signed_in` cause cannot say it: a provider's redirect comes back as `restored`. */
type Mark = "signedIn" | "signedOut";

export interface DeletingAccounts {
  mark(userId: string): void;
  unmark(userId: string): void;
  has(userId: string): boolean;
  /** Told when any account is marked or unmarked, in any tab. */
  subscribe(listener: () => void): () => void;
  /** The same identity, watched for a fresh sign-in. */
  clearOnSignIn(identity: Identity): Identity;
}

export function createDeletingAccounts(
  storage: Pick<
    Storage,
    "getItem" | "setItem" | "removeItem" | "key" | "length"
  > | null,
): DeletingAccounts {
  /** This page's own copy: a browser may keep nothing. */
  const marks = new Map<string, Mark>();
  const listeners = new Set<() => void>();
  const attempt = (work: () => void): void => {
    try {
      work();
    } catch {
      // The marks of this page stand.
    }
  };
  /** What another page or tab has done since. */
  function read(): void {
    attempt(() => {
      if (storage === null) return;
      const kept = new Map<string, Mark>();
      for (let i = 0; i < storage.length; i += 1) {
        const key = storage.key(i);
        if (key?.startsWith(PREFIX))
          kept.set(
            key.slice(PREFIX.length),
            storage.getItem(key) === "signedOut" ? "signedOut" : "signedIn",
          );
      }
      marks.clear();
      for (const [userId, mark] of kept) marks.set(userId, mark);
    });
  }
  function put(userId: string, mark: Mark | null): void {
    if (mark === null) marks.delete(userId);
    else marks.set(userId, mark);
    attempt(() => {
      if (mark === null) storage?.removeItem(PREFIX + userId);
      else storage?.setItem(PREFIX + userId, mark);
    });
  }
  const tell = (): void => listeners.forEach((listener) => listener());
  read();
  if (storage !== null && typeof window !== "undefined")
    window.addEventListener("storage", ({ key }) => {
      if (key !== null && !key.startsWith(PREFIX)) return;
      read();
      tell();
    });

  const unmark = (userId: string): void => {
    put(userId, null);
    tell();
  };
  function see(session: IdentitySession | null): void {
    for (const [userId, mark] of [...marks])
      if (userId !== session?.userId) put(userId, "signedOut");
      else if (mark === "signedOut") unmark(userId);
  }
  return {
    mark(userId) {
      put(userId, "signedIn");
      tell();
    },
    unmark,
    has: (userId) => marks.has(userId),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    clearOnSignIn(identity) {
      identity.onChange(see);
      return {
        ...identity,
        // Finding nobody signed in, or somebody, is not a change the port tells of.
        async load() {
          const session = await identity.load();
          see(session);
          return session;
        },
      };
    },
  };
}

export const browserStorage = (): Storage | null => {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
};
/** This browser's. */
export const deletingAccounts = createDeletingAccounts(browserStorage());
