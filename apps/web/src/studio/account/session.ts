// Whether the Studio keeps puzzles in an account, decided here and nowhere else: from who is signed
// in, the features `GET /me` names for them, and whether that account is being deleted on this
// device. A guest has no account to keep them in. The API decides again on every call.
import type { DeletingAccounts, Identity } from "../../identity";
import type { MakerSession, Moment, SessionSource } from "../contracts";
import { createListeners } from "@crossy/studio-desk";

const keyOf = (account: string): string => `crossy-studio-feature:${account}`;

export function createSessionSource({
  identity,
  deleting,
  storage,
  moments,
}: {
  identity: Pick<Identity, "getSession" | "onChange" | "loadProfile">;
  deleting: Pick<DeletingAccounts, "has" | "subscribe">;
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null;
  moments: (listener: (moment: Moment) => void) => () => void;
}): SessionSource {
  const changed = createListeners();
  /** What `/me` has said on this page. What it said last time stands until then, so a page that
   * starts offline still knows. */
  const heard = new Map<string, boolean>();
  /** Those with `suggest-looks`. It is not remembered: a page that starts offline can describe nothing. */
  const describing = new Set<string>();
  const remembered = (account: string): boolean => {
    try {
      return storage?.getItem(keyOf(account)) === "1";
    } catch {
      return false;
    }
  };
  const remember = (account: string, may: boolean): void => {
    heard.set(account, may);
    try {
      if (may) storage?.setItem(keyOf(account), "1");
      else storage?.removeItem(keyOf(account));
    } catch {
      // This page knows. The next one asks.
    }
  };

  function read(): MakerSession {
    const session = identity.getSession();
    if (session === null || session.isAnonymous)
      return { account: null, mayStart: false };
    const account = session.userId;
    return {
      account,
      mayStart: heard.get(account) ?? remembered(account),
      ...(describing.has(account) && { mayDescribe: true }),
      ...(deleting.has(account) && { paused: true }),
    };
  }
  let told = JSON.stringify(read());
  /** Tell only of a difference: a session is renewed every hour, and that is no news. */
  function look(): void {
    const now = JSON.stringify(read());
    if (now === told) return;
    told = now;
    changed.tell();
  }
  let asking: string | null = null;
  function ask(): void {
    const { account } = read();
    if (account === null || heard.has(account) || asking === account) return;
    asking = account;
    void identity
      .loadProfile()
      .then(({ userId, features }) => {
        remember(userId, features.includes("studio"));
        if (features.includes("suggest-looks")) describing.add(userId);
      })
      .catch(() => {}) // Asked again when it may work.
      .then(() => {
        asking = null;
        look();
      });
  }

  identity.onChange(() => {
    look();
    ask();
  });
  deleting.subscribe(look);
  moments((moment) => {
    if (moment !== "tick") ask();
  });
  ask();
  return { read, subscribe: changed.subscribe };
}
