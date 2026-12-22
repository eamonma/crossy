// One puzzle and its account copy (ARCHITECTURE.md, section 4.3): what to send, when, and what to
// do with the answer. Pure. The clock, the merge and every answer are passed in, and what to do
// comes back as a list; `runSync.ts` does it. Three documents decide everything: the last one the
// account confirmed (`base`), the one on this device (`working`), and the one sent and not
// answered yet (`sent`).
import { canonical } from "@crossy/studio";
import type {
  AccountOpenAnswer,
  AccountSaveAnswer,
  Held,
  Merge,
  Refusal,
  Sent,
  StudioDocument,
  SyncRecord,
  SyncStatus,
} from "../contracts";

/** Send after this much quiet, or this long after the first change while they keep coming. */
export const QUIET_MS = 2_000;
export const AT_MOST_MS = 10_000;
const FIRST_RETRY_MS = 2_000;
const LAST_RETRY_MS = 60_000;

/** One call to the account. At most one is out at a time. */
export type Call =
  | { readonly to: "save"; readonly sent: Sent }
  | { readonly to: "open"; readonly known: number | null }
  | { readonly to: "restore" };
export type Answer =
  AccountSaveAnswer | AccountOpenAnswer | { readonly status: "restored" };

export type SyncEvent =
  /** The maker changed the document. */
  | { readonly type: "edited"; readonly document: StudioDocument }
  /** The time `dueAt` named has come. */
  | { readonly type: "tick" }
  /** See whether another device changed it. */
  | { readonly type: "look" }
  /** Do not wait any longer: back online, signed in again, or asked to. */
  | { readonly type: "now" }
  /** The maker wants a puzzle that another device deleted back. */
  | { readonly type: "restore" }
  | { readonly type: "answered"; readonly answer: Answer };

/** In order. */
export type Effect =
  /** This document has changes from another device in it: it is the working copy now. */
  | { readonly type: "show"; readonly document: StudioDocument }
  /** Write `recordOf` down before doing what follows. */
  | { readonly type: "keep" }
  | { readonly type: "ask"; readonly call: Call }
  /** Two devices clashed, and the other copy is now kept as a version. */
  | { readonly type: "clashed" }
  /** The puzzle is on this device only from now on. */
  | { readonly type: "forget" };

type Stopped =
  | { readonly status: "deleted" | "gone" | "tooNew" | "notSignedIn" }
  | { readonly status: "refused"; readonly reason: Refusal };

export interface SyncState extends SyncRecord {
  readonly working: StudioDocument;
  readonly asking: Call["to"] | null;
  /** When to send what is not sent. Null: nothing is waiting to be. */
  readonly due: number | null;
  /** The first change since the last send. */
  readonly changedAt: number | null;
  /** After a failure, nothing is asked before this. */
  readonly notBefore: number;
  readonly failures: number;
  readonly stopped: Stopped | null;
  /** Restore was pressed while something else was being asked. */
  readonly restoring: boolean;
}
export interface SyncContext {
  readonly now: number;
  readonly merge: Merge;
}
/** Signing in, or another document, can end these. The others need more than time. */
const mayGoOn = ({ status }: Stopped): boolean =>
  status === "notSignedIn" || status === "refused";
type Outcome = readonly [SyncState, readonly Effect[]];

const KEEP: Effect = { type: "keep" };
const same = (a: StudioDocument, b: StudioDocument): boolean =>
  a === b || canonical(a) === canonical(b);

/** Is there anything here the account lacks? If so it is due now. */
function settled(state: SyncState, now: number): SyncState {
  const { base, working } = state;
  return base !== null && same(working, base.document)
    ? {
        ...state,
        base: { ...base, document: working },
        due: null,
        changedAt: null,
      }
    : { ...state, due: now };
}

export const start = (
  { base, sent }: SyncRecord,
  working: StudioDocument,
  now: number,
): SyncState =>
  settled(
    {
      base,
      sent,
      working,
      asking: null,
      due: null,
      changedAt: null,
      notBefore: 0,
      failures: 0,
      stopped: null,
      restoring: false,
    },
    now,
  );

export const recordOf = ({ base, sent }: SyncState): SyncRecord => ({
  base,
  sent,
});
/** The account has everything there is here. */
export const allSaved = ({ base, sent, due, stopped }: SyncState): boolean =>
  base !== null && sent === null && due === null && stopped === null;

export function statusOf(state: SyncState): SyncStatus {
  if (state.stopped !== null) return state.stopped;
  if (allSaved(state)) return { status: "saved" };
  return { status: state.failures > 0 ? "offline" : "saving" };
}

/** When to send a `tick`. Null: an event or an answer comes first. */
export function dueAt(state: SyncState): number | null {
  if (state.asking !== null || state.stopped !== null) return null;
  if (state.sent !== null) return state.notBefore;
  return state.due === null ? null : Math.max(state.due, state.notBefore);
}

const ask = (state: SyncState, call: Call): Outcome => [
  { ...state, asking: call.to },
  [{ type: "ask", call }],
];
/** Remember the document as sent, then send it. */
function send(state: SyncState, from: number | null, keepPrevious = false) {
  const sent: Sent = { document: state.working, from, keepPrevious };
  const [next, asked] = ask(
    { ...state, sent, due: null, changedAt: null },
    { to: "save", sent },
  );
  return [next, [KEEP, ...asked]] as const;
}

/** Send what is due, if anything is. A document already sent goes again as it was: the account may
 * have it, and another in its place would then clash with the maker's own work. */
function advance(state: SyncState, now: number): Outcome {
  const due = dueAt(state);
  if (due === null || now < due) return [state, []];
  if (state.sent !== null) return ask(state, { to: "save", sent: state.sent });
  const checked = settled(state, now);
  return checked.due === null
    ? [checked, [KEEP]]
    : send(checked, checked.base?.revision ?? null);
}

/** Do these, then whatever is due. */
function then(state: SyncState, first: readonly Effect[], now: number) {
  const [next, effects] = advance(state, now);
  return [
    next,
    // One `keep` writes down all of it.
    [...first, ...effects.filter((e) => e !== KEEP || !first.includes(KEEP))],
  ] as const;
}

/** The account has what was sent. */
function landed(state: SyncState, sent: Sent, revision: number, now: number) {
  const base = { revision, document: sent.document };
  return then(
    settledIfIdle({ ...state, base, sent: null }, now),
    sent.keepPrevious ? [KEEP, { type: "clashed" }] : [KEEP],
    now,
  );
}
/** Changes made while a save was out keep their own time to go. */
const settledIfIdle = (state: SyncState, now: number): SyncState =>
  state.changedAt === null ? settled(state, now) : state;

/** Another device's copy, or this one's own. */
function meet(state: SyncState, theirs: Held, { now, merge }: SyncContext) {
  const { base, sent, working } = state;
  const { revision, document: there } = theirs;
  if (sent !== null && same(there, sent.document))
    return landed(state, sent, revision, now);
  const met = { ...state, sent: null };
  const take = (document: StudioDocument): Outcome =>
    then(
      settled(
        { ...met, base: { revision, document: there }, working: document },
        now,
      ),
      same(document, working)
        ? [KEEP]
        : [{ type: "show", document } as const, KEEP],
      now,
    );
  if (same(working, there)) return take(working);
  if (base !== null) {
    if (same(working, base.document)) return take(there);
    if (same(there, base.document)) return take(working);
    const merged = merge(base.document, working, there);
    if (merged.status === "merged") return take(merged.document);
  }
  // A clash, or no copy that both started from. `base` stays as it is until this lands, so a third
  // save in between is judged from the same start.
  return send(met, revision, true);
}

function answered(state: SyncState, answer: Answer, context: SyncContext) {
  const { now } = context;
  const heard = {
    ...state,
    asking: null,
    failures: 0,
    notBefore: 0,
    restoring: false,
  };
  const awake = { ...heard, stopped: null };
  switch (answer.status) {
    case "offline": {
      const wait = Math.min(
        FIRST_RETRY_MS * 2 ** state.failures,
        LAST_RETRY_MS,
      );
      return [
        {
          ...heard,
          failures: state.failures + 1,
          notBefore: now + Math.max(wait, answer.retryAfterMs ?? 0),
        },
        [],
      ] as const;
    }
    case "saved":
      return state.sent === null
        ? advance(heard, now)
        : landed(heard, state.sent, answer.revision, now);
    case "changedElsewhere":
      return ask(heard, { to: "open", known: null });
    case "opened":
      return meet(awake, answer, context);
    case "unchanged":
      return advance(awake, now);
    case "restored":
      return ask(awake, { to: "open", known: state.base?.revision ?? null });
    case "gone":
      // Never made again from here. The account itself may have been deleted, and would then have
      // work in it that its maker wanted gone.
      return [
        { ...heard, stopped: { status: "gone" } },
        [{ type: "forget" }],
      ] as const;
    case "refused":
      // What was typed since may be a document it takes.
      if (state.changedAt !== null)
        return advance({ ...heard, sent: null }, now);
      return [
        { ...heard, sent: null, due: null, stopped: answer },
        [],
      ] as const;
    case "deleted":
      if (state.restoring) return ask(heard, { to: "restore" });
      return [{ ...heard, stopped: { status: "deleted" } }, []] as const;
    case "tooNew":
    case "notSignedIn":
      return [{ ...heard, stopped: { status: answer.status } }, []] as const;
  }
}

export function step(
  state: SyncState,
  event: SyncEvent,
  context: SyncContext,
): Outcome {
  const { now } = context;
  const { asking, stopped } = state;
  switch (event.type) {
    case "edited": {
      if (event.document === state.working) return [state, []];
      const changedAt = state.changedAt ?? now;
      return [
        {
          ...state,
          working: event.document,
          changedAt,
          // A puzzle the account has never had goes at once: until then only this device has it.
          due:
            state.base === null && state.sent === null && stopped === null
              ? (state.due ?? now)
              : Math.min(now + QUIET_MS, changedAt + AT_MOST_MS),
          // The next document may be one the account takes.
          stopped: stopped?.status === "refused" ? null : stopped,
        },
        [],
      ];
    }
    case "tick":
      return advance(state, now);
    case "look":
      return asking !== null ||
        state.base === null ||
        state.sent !== null ||
        now < state.notBefore ||
        (stopped !== null && stopped.status !== "deleted")
        ? [state, []]
        : ask(state, { to: "open", known: state.base.revision });
    case "now": {
      if (stopped !== null && !mayGoOn(stopped)) return [state, []];
      const eager = { ...state, stopped: null, notBefore: 0 };
      return advance(state.sent === null ? settled(eager, now) : eager, now);
    }
    case "restore":
      if (stopped?.status !== "deleted") return [state, []];
      return asking === null
        ? ask(state, { to: "restore" })
        : [{ ...state, restoring: true }, []];
    case "answered":
      return answered(state, event.answer, context);
  }
}
