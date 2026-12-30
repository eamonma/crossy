// Does what `sync.ts` decides, for one puzzle, for as long as this tab has the right to edit it: a
// timer, one call to the account at a time, and what is remembered written down before each call.
import { DocumentUnreadable, SchemaTooNew, migrate } from "@crossy/studio";
import type {
  AccountPort,
  AccountStorage,
  Held,
  Merge,
  StudioDocument,
  SyncNotice,
  SyncRecord,
} from "../contracts";
import { createListeners } from "@crossy/studio-desk";
import { allSaved, dueAt, recordOf, start, statusOf, step } from "./sync";
import type { Answer, Call, SyncEvent } from "./sync";

/** The puzzle as it is on this device now. */
export interface WorkingCopy {
  read(): StudioDocument;
  subscribe(listener: () => void): () => void;
  /** Take a document with changes from another device in it. */
  show(document: StudioDocument): void;
  /** Put what `read` returns on the device. Its revision there, or null when that failed. */
  store(): Promise<number | null>;
}

export interface RunningSync {
  read(): SyncNotice;
  subscribe(listener: () => void): () => void;
  /** See whether another device changed the puzzle. */
  look(): void;
  /** Send now, and forget any wait after a failure. */
  now(): void;
  /** Bring a puzzle deleted elsewhere back, with what is here. */
  restore(): void;
  /** Resolves when nothing more will happen by itself, and what is remembered is written down. */
  rest(): Promise<void>;
  stop(): void;
}

/** Calls back once, after this long. */
export type Later = (ms: number, run: () => void) => () => void;
const later: Later = (ms, run) => {
  const timer = setTimeout(run, ms);
  return () => clearTimeout(timer);
};

/** The same answer, with its document in today's shape. */
function readable(answer: Answer): Answer {
  if (answer.status !== "opened") return answer;
  try {
    return { ...answer, document: migrate(answer.document) };
  } catch (error) {
    // Neither is a copy to merge into the maker's work or to write over.
    if (error instanceof SchemaTooNew || error instanceof DocumentUnreadable)
      return { status: "tooNew" };
    throw error;
  }
}

/** What was remembered before this version of Crossy, in today's shape: as it was it would differ from
 * the working copy in its schema alone, or be sent again to an account that has a newer one and be
 * refused each time (INV-S9). One that cannot be read stays as it is. */
function current({ base, sent }: SyncRecord): SyncRecord {
  const brought = <T extends { readonly document: StudioDocument }>(
    held: T | null,
  ): T | null => {
    if (held === null) return null;
    try {
      return { ...held, document: migrate(held.document) };
    } catch {
      return held;
    }
  };
  return { base: brought(base), sent: brought(sent) };
}

export function runSync({
  id,
  port,
  merge,
  copy,
  storage,
  record,
  now,
  after = later,
}: {
  id: string;
  port: AccountPort;
  merge: Merge;
  copy: WorkingCopy;
  storage: Pick<AccountStorage, "keep" | "forgetAccount">;
  record: SyncRecord;
  now: () => number;
  after?: Later;
}): RunningSync {
  const told = createListeners();
  let state = start(current(record), copy.read(), now());
  const held = (): Held | null => (allSaved(state) ? state.base : null);
  let notice: SyncNotice = {
    status: statusOf(state),
    clashes: 0,
    there: state.base !== null,
    held: held(),
  };
  let stopped = false;
  let cancel: (() => void) | null = null;
  let resting: (() => void)[] = [];
  /** What is written down, in order. A call waits for what comes before it. */
  let written: Promise<void> = Promise.resolve();

  /** The device's copy first, then what is remembered of the account's: a base that is ahead of
   * the copy beside it would read as the maker having deleted the difference. */
  async function writeDown(): Promise<void> {
    for (let tries = 0; tries < 3 && !stopped; tries += 1) {
      const at = await copy.store();
      // The device is full, or gone. What it remembers is then older, which costs a needless
      // merge at worst; the account can still take the document.
      if (at === null || stopped || copy.read() !== state.working) return;
      const kept = await storage
        .keep(id, at, recordOf(state), allSaved(state))
        .catch(() => true);
      if (kept) return;
    }
  }
  async function call(what: Call): Promise<void> {
    let answer: Answer;
    try {
      answer = readable(await asked(what));
    } catch {
      answer = { status: "offline" };
    }
    put({ type: "answered", answer });
  }
  function asked(what: Call): Promise<Answer> {
    if (what.to === "open") return port.open(id, what.known);
    if (what.to === "restore") return port.restore(id) as Promise<Answer>;
    const { document, from, keepPrevious } = what.sent;
    return from === null
      ? port.create(id, document)
      : port.save(id, document, from, keepPrevious);
  }

  function put(event: SyncEvent): void {
    if (stopped) return;
    const [next, effects] = step(state, event, { now: now(), merge });
    state = next;
    let { clashes } = notice;
    for (const effect of effects)
      if (effect.type === "show") copy.show(effect.document);
      else if (effect.type === "clashed") clashes += 1;
      else if (effect.type === "keep") written = written.then(writeDown);
      else if (effect.type === "forget")
        written = written
          .then(() => storage.forgetAccount(id))
          // It is asked for, and forgotten, the next time.
          .catch(() => {});
      else
        void written.then(() => {
          if (!stopped) void call(effect.call);
        });
    say(clashes);
    plan();
  }
  function say(clashes: number): void {
    const status = statusOf(state);
    if (
      clashes === notice.clashes &&
      status.status === notice.status.status &&
      status.status !== "refused" &&
      (state.base !== null) === notice.there &&
      held()?.revision === notice.held?.revision
    )
      return;
    notice = { status, clashes, there: state.base !== null, held: held() };
    told.tell();
  }
  function plan(): void {
    cancel?.();
    cancel = null;
    const due = dueAt(state);
    const wait = due === null ? null : Math.max(0, due - now());
    if (wait !== null) cancel = after(wait, () => put({ type: "tick" }));
    if (state.asking !== null || wait === 0) return;
    const done = resting;
    resting = [];
    void written.then(() => done.forEach((resolve) => resolve()));
  }

  const unsubscribe = copy.subscribe(() => {
    const document = copy.read();
    if (document !== state.working) put({ type: "edited", document });
  });
  // Nothing to send may be news to the device: undo steps saved alone look like a change to it.
  if (allSaved(state)) written = writeDown();
  plan();
  return {
    read: () => notice,
    subscribe: told.subscribe,
    look: () => put({ type: "look" }),
    now: () => put({ type: "now" }),
    restore: () => put({ type: "restore" }),
    rest: () =>
      new Promise((resolve) => {
        if (stopped) return resolve();
        resting.push(resolve);
        plan();
      }),
    stop() {
      stopped = true;
      cancel?.();
      unsubscribe();
      resting.forEach((resolve) => resolve());
    },
  };
}
