// One Undo for everything on screen. The puzzle and the layout each keep their own steps, since a
// layout is never part of a puzzle (INV-S13), and the key takes back whichever came last.
export interface Undoable {
  /** When the step Undo would take back was made, or null. */
  undoAt(): number | null;
  /** When the step Redo would put back was made, or null. */
  redoAt(): number | null;
  undo(): void;
  redo(): void;
}

export interface Timeline {
  canUndo(): boolean;
  canRedo(): boolean;
  undo(): void;
  redo(): void;
}

export function createTimeline(parts: readonly Undoable[]): Timeline {
  const lastDone = (): Undoable | null =>
    parts
      .filter((part) => part.undoAt() !== null)
      .sort((a, b) => b.undoAt()! - a.undoAt()!)[0] ?? null;
  /** The earliest step waiting, and only if nothing was done after it: a new step ends Redo. */
  const firstUndone = (): Undoable | null => {
    const next = parts
      .filter((part) => part.redoAt() !== null)
      .sort((a, b) => a.redoAt()! - b.redoAt()!)[0];
    const last = lastDone()?.undoAt() ?? -Infinity;
    return next !== undefined && next.redoAt()! >= last ? next : null;
  };
  return {
    canUndo: () => lastDone() !== null,
    canRedo: () => firstUndone() !== null,
    undo: () => lastDone()?.undo(),
    redo: () => firstUndone()?.redo(),
  };
}
