// One Undo for everything on screen. The puzzle and the layout each keep their own steps, since a
// layout is never part of a puzzle (INV-S13), and the key takes back whichever came last.
import { createListeners } from "../store/listeners";

export interface Undoable {
  /** When the step Undo would take back was made, or null. */
  undoAt(): number | null;
  /** When the step Redo would put back was made, or null. */
  redoAt(): number | null;
  undo(): void;
  redo(): void;
  /** Something is going that Undo would end first, whether or not there is a step. */
  busy?(): boolean;
  /** The step Undo would take back: the same thing until it is another step. Its time when absent. */
  step?(): unknown;
  /** Told when its steps may have changed. */
  subscribe?(listener: () => void): () => void;
}

export interface Timeline {
  canUndo(): boolean;
  canRedo(): boolean;
  undo(): void;
  redo(): void;
  /** The step Undo would take back now, or null: the same thing until it is another step. */
  step(): unknown;
  subscribe(listener: () => void): () => void;
}

export function createTimeline(parts: readonly Undoable[]): Timeline {
  const listeners = createListeners();
  for (const part of parts) part.subscribe?.(listeners.tell);
  const lastDone = (): Undoable | null =>
    parts
      .filter((part) => part.undoAt() !== null)
      .sort((a, b) => b.undoAt()! - a.undoAt()!)[0] ?? null;
  /** What Undo is for: whatever is going, else whatever came last. */
  const first = (): Undoable | null =>
    parts.find((part) => part.busy?.() === true) ?? lastDone();
  /** The earliest step waiting, and only if nothing was done after it: a new step ends Redo. */
  const firstUndone = (): Undoable | null => {
    const next = parts
      .filter((part) => part.redoAt() !== null)
      .sort((a, b) => a.redoAt()! - b.redoAt()!)[0];
    const last = lastDone()?.undoAt() ?? -Infinity;
    return next !== undefined && next.redoAt()! >= last ? next : null;
  };
  return {
    canUndo: () => first() !== null,
    canRedo: () => firstUndone() !== null,
    undo: () => first()?.undo(),
    redo: () => firstUndone()?.redo(),
    step() {
      const last = lastDone();
      if (last === null) return null;
      return last.step === undefined ? last.undoAt() : last.step();
    },
    subscribe: listeners.subscribe,
  };
}
