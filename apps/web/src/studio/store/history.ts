// Undo and redo for one puzzle on this device (ARCHITECTURE.md, section 4.2). A step holds what
// changed, not the command that changed it. Pure: the time arrives with the step.
import type { Change } from "../contracts";

export interface Step {
  readonly changes: readonly Change[];
  readonly at: number;
  /** Steps with the same key moments apart are one step: typing in one clue. */
  readonly join?: string;
}
export interface History {
  readonly undo: readonly Step[];
  readonly redo: readonly Step[];
}
export const NO_HISTORY: History = { undo: [], redo: [] };

/** A pause this long starts a new step. */
export const JOIN_WITHIN_MS = 1500;
/** The most the undo steps may take, in characters of saved text; the oldest go first. */
export const HISTORY_LIMIT = 2_000_000;

const sizeOf = (step: Step): number =>
  step.changes.reduce(
    (n, c) =>
      n + c.path.length + (c.before?.length ?? 0) + (c.after?.length ?? 0),
    0,
  );

/** Two runs of changes as one: each address from its first value to its last. */
function joined(first: readonly Change[], then: readonly Change[]): Change[] {
  const byPath = new Map(first.map((change) => [change.path, change]));
  for (const change of then) {
    const { before } = byPath.get(change.path) ?? change;
    byPath.set(change.path, {
      path: change.path,
      ...(before !== undefined && { before }),
      ...(change.after !== undefined && { after: change.after }),
    });
  }
  return [...byPath.values()].filter((c) => c.before !== c.after);
}

export function record(history: History, step: Step): History {
  if (step.changes.length === 0) return history;
  const last = history.undo.at(-1);
  const joins =
    last !== undefined &&
    history.redo.length === 0 &&
    step.join !== undefined &&
    step.join === last.join &&
    step.at - last.at <= JOIN_WITHIN_MS;
  let undo = joins
    ? [
        ...history.undo.slice(0, -1),
        { ...step, changes: joined(last.changes, step.changes) },
      ].filter((s) => s.changes.length > 0)
    : [...history.undo, step];
  let size = undo.reduce((n, s) => n + sizeOf(s), 0);
  while (undo.length > 1 && size > HISTORY_LIMIT) {
    size -= sizeOf(undo[0]!);
    undo = undo.slice(1);
  }
  return { undo, redo: [] };
}

/** Move the last step across. The step is the caller's to apply; null when there is none. */
export function stepBack(
  history: History,
): { step: Step; history: History } | null {
  const step = history.undo.at(-1);
  if (step === undefined) return null;
  return {
    step,
    history: {
      undo: history.undo.slice(0, -1),
      redo: [...history.redo, step],
    },
  };
}
export function stepForward(
  history: History,
): { step: Step; history: History } | null {
  const step = history.redo.at(-1);
  if (step === undefined) return null;
  return {
    step,
    history: { undo: [...history.undo, step], redo: history.redo.slice(0, -1) },
  };
}

/** The history read back from storage. Anything else is no history, never an error. */
export function readHistory(stored: unknown): History {
  const isStep = (step: unknown): step is Step =>
    typeof step === "object" &&
    step !== null &&
    Array.isArray((step as Step).changes) &&
    typeof (step as Step).at === "number";
  const { undo, redo } = (stored ?? {}) as Partial<History>;
  return Array.isArray(undo) &&
    Array.isArray(redo) &&
    [...undo, ...redo].every(isStep)
    ? { undo, redo }
    : NO_HISTORY;
}
