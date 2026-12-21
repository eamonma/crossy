// The keyboard and a rebus entry (design/solve/REBUS.md R3, R11 to R17), as one pure transform
// beside keyEffect: the room asks this first, and a null answer hands the key to keyEffect.
// Escape and Insert open an entry (NYT's and Across Lite's keys). While one is open, letters grow
// it, Backspace trims it, Enter writes it and steps on as a typed letter would, Escape cancels it,
// and the moves (arrows, Tab) write it and then move. Nothing about an entry reaches the wire until
// it is written, and an entry that changed nothing writes nothing.
import { typingAdvance } from "@crossy/engine";
import { keyEffect } from "./actions";
import type { InputEnv, Mutation, Selection } from "./actions";
import { DEFAULT_NAV_PREFS } from "./prefs";
import { openRebus, rebusBackspace, rebusLetter, rebusWrite } from "./rebus";
import type { RebusEntry } from "./rebus";

export interface RebusKeyEffect {
  /** The entry after this key; null when it closed (or never opened). */
  readonly entry: RebusEntry | null;
  readonly selection: Selection;
  readonly mutations: readonly Mutation[];
  /** `.` asks the room to flip pencil, as keyEffect's does. */
  readonly togglePencil?: true;
  /** An eleventh letter was refused (R9): the room shows and says the cap. */
  readonly full?: true;
}

/** The keys that open an entry when none is open (R3). */
export const OPEN_KEYS: readonly string[] = ["Escape", "Insert"];

/** The keys that write an open entry and step on (R12). */
const WRITE_KEYS = new Set(["Enter"]);

/** The key that cancels an open entry: nothing written, the cursor in place (R12). */
const CANCEL_KEY = "Escape";

/** The moves that write an open entry and then move (R13). */
const MOVE_KEYS = new Set([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Tab",
]);

/** The write an entry leaves behind, as mutations: one place, or none (R14). */
export function rebusLeave(
  entry: RebusEntry,
  pencil: boolean,
): readonly Mutation[] {
  const write = rebusWrite(entry);
  if (write === null) return [];
  return [
    pencil
      ? {
          type: "placeLetter",
          cell: write.cell,
          value: write.value,
          pencil: true,
        }
      : { type: "placeLetter", cell: write.cell, value: write.value },
  ];
}

/**
 * One key against the open entry, or against none. `values` is what each square renders now, for
 * an entry's opening value. Null when the key is not the entry's business (no entry open and not an
 * opening key, or a key the entry passes through), so the caller falls through to keyEffect.
 */
export function rebusKeyEffect(
  env: InputEnv,
  values: ReadonlyMap<number, string>,
  entry: RebusEntry | null,
  key: string,
  shiftKey: boolean,
): RebusKeyEffect | null {
  const { selection } = env;
  if (entry === null) {
    if (!OPEN_KEYS.includes(key) || env.frozen) return null;
    return {
      entry: openRebus(selection.cell, values.get(selection.cell) ?? null),
      selection,
      mutations: [],
    };
  }

  // A room that ended under an open entry closes it, writing nothing (R17).
  if (env.frozen) return { entry: null, selection, mutations: [] };

  // Escape cancels, as it does everywhere: the square keeps what it held (R12).
  if (key === CANCEL_KEY) return { entry: null, selection, mutations: [] };

  const pencil = env.pencil === true;

  if (WRITE_KEYS.has(key)) {
    const mutations = rebusLeave(entry, pencil);
    if (mutations.length === 0) return { entry: null, selection, mutations };
    // Step on exactly as a typed letter in this square would (typing-advance.json).
    const hadLetter = env.filled.has(entry.cell);
    const filledAfter = new Set(env.filled);
    filledAfter.add(entry.cell);
    const next = typingAdvance(
      env.grid,
      selection.direction,
      entry.cell,
      filledAfter,
      hadLetter,
      env.prefs ?? DEFAULT_NAV_PREFS,
    );
    return {
      entry: null,
      selection: { cell: next.cell, direction: next.direction },
      mutations,
    };
  }

  if (MOVE_KEYS.has(key)) {
    const mutations = rebusLeave(entry, pencil);
    const filled = new Set(env.filled);
    if (mutations.length > 0) filled.add(entry.cell);
    const moved = keyEffect({ ...env, filled }, key, shiftKey);
    return {
      entry: null,
      selection: moved?.selection ?? selection,
      mutations,
    };
  }

  switch (key) {
    case "Backspace":
    case "Delete": {
      const next = rebusBackspace(entry);
      return { entry: next, selection, mutations: [] };
    }
    case " ":
      return { entry, selection, mutations: [] };
    case ".":
      return { entry, selection, mutations: [], togglePencil: true };
    default: {
      if (key.length !== 1) return null;
      const next = rebusLetter(entry, key);
      if (next === "full")
        return { entry, selection, mutations: [], full: true };
      // A character outside A-Z0-9 comes back unchanged and is not the entry's: it falls through
      // to the board's other keys (the reaction keys), which type nothing.
      if (next === entry) return null;
      return { entry: next, selection, mutations: [] };
    }
  }
}
