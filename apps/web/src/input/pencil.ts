// Pencil mode's two derivations (D33), pure. The mode itself is LiveApp's local state: off every
// time a room opens and never persisted, so a forgotten toggle can never grey a later solve.
import type { GameStatus } from "@crossy/protocol";

/** Whether the room offers pencil at all: only where someone can type. */
export function pencilOffered(room: {
  readonly status: GameStatus;
  readonly spectator: boolean;
}): boolean {
  return room.status === "ongoing" && !room.spectator;
}

const NONE: ReadonlySet<number> = new Set();

/**
 * The squares whose composite letter renders pencil. A solved board renders every letter as ink
 * (PROTOCOL.md §10, non-normative client guidance): a solved grid looks solved, and the log keeps
 * the record. An ended board keeps its guesses as they stood.
 */
export function pencilCells(
  store: { renderPencil(cell: number): boolean },
  cellCount: number,
  status: GameStatus,
): ReadonlySet<number> {
  if (status === "completed") return NONE;
  const out = new Set<number>();
  for (let cell = 0; cell < cellCount; cell += 1)
    if (store.renderPencil(cell)) out.add(cell);
  return out;
}
