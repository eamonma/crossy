// One tab edits a puzzle at a time (ARCHITECTURE.md, section 4.3). Each tab with the puzzle open
// asks the browser for the same lock. The one that has it edits; the others wait their turn, read
// only, so closing the editing tab lets the next one in by itself. "Edit here" asks the holder to
// save and let go, and takes the lock outright if it does not answer.
import type { TabChannel } from "./changes";

export type LockState =
  /** Asked, and not answered yet. */
  "asking" | "here" | "elsewhere";

/** The part of `navigator.locks` used here. */
export type Locks = Pick<LockManager, "request">;

export interface EditLock {
  state(): LockState;
  /** Edit in this tab. */
  take(): void;
  close(): void;
}

/** How long the holder has to save before the lock is taken from it. */
export const HAND_OVER_MS = 1500;
/** How long a tab that let go waits before asking again, so the tab that asked is served first. */
const STEP_BACK_MS = 400;
/** Whoever holds the lock by this name may change the puzzle. */
export const lockName = (id: string): string => `crossy-studio:${id}`;

export function createEditLock({
  id,
  locks,
  channel,
  letGo,
  changed,
}: {
  id: string;
  /** Null in a browser without locks: every tab may then edit, and a save that lost says so. */
  locks: Locks | null;
  channel: TabChannel;
  /** Save what is not saved. Called while this tab still has the lock. */
  letGo(): Promise<void>;
  changed(state: LockState): void;
}): EditLock {
  const name = lockName(id);
  let state: LockState = "asking";
  let closed = false;
  let release: (() => void) | null = null;
  let waiting: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function put(next: LockState): void {
    if (closed || next === state) return;
    state = next;
    changed(next);
  }
  /** Called with the lock, or with null when another tab has it. Holds it until `release`. */
  const hold = (lock: Lock | null): Promise<void> | undefined => {
    if (lock === null) {
      put("elsewhere");
      return undefined;
    }
    if (closed) return undefined;
    waiting = null;
    return new Promise((resolve) => {
      release = resolve;
      put("here");
    });
  };
  /** Another tab took the lock: nothing to save to any more. */
  const lost = (error: unknown): void => {
    if ((error as { name?: string } | null)?.name !== "AbortError") throw error;
    if (release === null) return;
    release = null;
    put("elsewhere");
    wait();
  };
  function wait(): void {
    if (closed || locks === null) return;
    waiting = new AbortController();
    const { signal } = waiting;
    locks.request(name, { signal }, hold).catch((error: unknown) => {
      // This tab stopped waiting. It may have the lock by another road by now.
      if (!signal.aborted) lost(error);
    });
  }
  function ask(): void {
    if (locks === null) {
      queueMicrotask(() => put("here"));
      return;
    }
    locks
      .request(name, { ifAvailable: true }, hold)
      .catch(lost)
      .then(() => {
        if (state === "elsewhere" && waiting === null) wait();
      });
  }

  const stop = channel.listen((message) => {
    if (message.type !== "handOver" || message.id !== id) return;
    // Everyone but the tab that asked steps back, so it is the next in line.
    waiting?.abort();
    waiting = null;
    const later = (): void => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (release === null && waiting === null) wait();
      }, STEP_BACK_MS);
    };
    if (release === null) return later();
    const go = release;
    void letGo().finally(() => {
      if (release !== go) return;
      release = null;
      put("elsewhere");
      go();
      later();
    });
  });

  ask();
  return {
    state: () => state,
    take() {
      if (closed || locks === null || release !== null) return;
      if (waiting === null) wait();
      channel.send({ type: "handOver", id });
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (release !== null || closed) return;
        waiting?.abort();
        locks.request(name, { steal: true }, hold).catch(lost);
      }, HAND_OVER_MS);
    },
    close() {
      closed = true;
      clearTimeout(timer);
      stop();
      waiting?.abort();
      release?.();
      release = null;
    },
  };
}
