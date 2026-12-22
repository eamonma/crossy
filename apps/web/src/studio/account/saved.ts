// What publishing and versions work on is what the account holds, so both first wait for the open
// puzzle to be saved there, or say why it is not going to be.
import type { AccountCopy, Held, Hurdle, SyncNotice } from "../contracts";
import type { OpenedPuzzle } from "../store/openPuzzle";

/** Null: it is on its way. */
function hurdleOf({ status }: SyncNotice): Hurdle | null {
  switch (status.status) {
    case "saved":
    case "saving":
      return null;
    case "notSignedIn":
      return "signIn";
    case "tooNew":
      return "newer";
    default:
      return status.status;
  }
}

/** `outside`: this page does not send the puzzle to an account, whatever it is waiting for. */
export function accountCopyOf(
  puzzle: Pick<OpenedPuzzle, "notice" | "save" | "look">,
  outside: () => boolean,
): AccountCopy {
  const notice = (): SyncNotice | null => puzzle.notice.read().account;
  return {
    there: () => notice()?.there ?? false,
    held: () => notice()?.held ?? null,
    clashes: () => notice()?.clashes ?? 0,
    hurdle() {
      if (outside()) return "noAccount";
      // Between opening the puzzle and the first word from the account there is nothing in the way.
      const now = notice();
      return now === null ? null : hurdleOf(now);
    },
    subscribe: puzzle.notice.subscribe,
    save: () => void puzzle.save(),
    look: puzzle.look,
  };
}

/** Resolves with the first answer that is not undefined, asked for each time the copy changes. */
function first<T>(copy: AccountCopy, answer: () => T | undefined): Promise<T> {
  return new Promise((resolve) => {
    let stop: (() => void) | null = null;
    let done = false;
    const look = (): void => {
      if (done) return;
      const found = answer();
      if (found === undefined) return;
      done = true;
      stop?.();
      resolve(found);
    };
    stop = copy.subscribe(look);
    look();
    if (done) stop();
  });
}

/** What the account holds, once that is everything here. Null when it is `over` first. */
export function whenSaved(
  copy: AccountCopy,
  over: () => boolean,
): Promise<Held | Hurdle | null> {
  const before = copy.clashes();
  const saved = first<Held | Hurdle | null>(copy, () => {
    if (over()) return null;
    if (copy.clashes() > before) return "clash";
    return copy.hurdle() ?? copy.held() ?? undefined;
  });
  if (copy.hurdle() === null && copy.held() === null) copy.save();
  return saved;
}

/** Null once the account has some copy of the puzzle, so there is something to ask it about. */
export const whenThere = (copy: AccountCopy): Promise<Hurdle | null> =>
  first<Hurdle | null>(copy, () =>
    copy.there() ? null : (copy.hurdle() ?? undefined),
  );
