// Undo and redo for one puzzle on one device (ARCHITECTURE.md, section 4.2). A step holds what
// changed, not the command that changed it, so a command can change its meaning in a later version
// without breaking a saved step. Plain data: it is stored beside the puzzle and read back after a
// reload. The time arrives with a step. Applying one is `patch`.
import type { Change } from "./changes";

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
    (size, { path, before = "", after = "" }) =>
      size + path.length + before.length + after.length,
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

/** The history after a step. A step that changed nothing is not one. */
export function record(history: History, step: Step): History {
  if (step.changes.length === 0) return history;
  const last = history.undo.at(-1);
  const joins =
    last !== undefined &&
    history.redo.length === 0 &&
    step.join !== undefined &&
    step.join === last.join &&
    step.at - last.at <= JOIN_WITHIN_MS;
  const undo = joins
    ? [
        ...history.undo.slice(0, -1),
        { ...step, changes: joined(last.changes, step.changes) },
      ].filter(({ changes }) => changes.length > 0)
    : [...history.undo, step];
  let size = undo.reduce((sum, s) => sum + sizeOf(s), 0);
  // The last step stays however large: a maker can always undo what they just did.
  while (undo.length > 1 && size > HISTORY_LIMIT) size -= sizeOf(undo.shift()!);
  return { undo, redo: [] };
}

export interface Move {
  /** Apply its changes: backward for `stepBack`, forward for `stepForward`. */
  readonly step: Step;
  readonly history: History;
}

/** Undo: the last step, and the history without it. Null when there is none. */
export function stepBack({ undo, redo }: History): Move | null {
  const step = undo.at(-1);
  return step === undefined
    ? null
    : { step, history: { undo: undo.slice(0, -1), redo: [...redo, step] } };
}

/** Redo: the step last undone, and the history with it back. Null when there is none. */
export function stepForward({ undo, redo }: History): Move | null {
  const step = redo.at(-1);
  return step === undefined
    ? null
    : { step, history: { undo: [...undo, step], redo: redo.slice(0, -1) } };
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
