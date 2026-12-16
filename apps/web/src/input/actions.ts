// The Wave 2.1d keyboard map and pointer paths (ROADMAP "Wave 2.1d desktop
// interaction spec"), as pure transforms: environment plus key in, next selection
// plus mutations out. Every cursor move goes through packages/engine's navigation
// ops, so the input layer cannot drift from the navigation vectors (the throwaway
// playground module this replaces is deleted).
import {
  backspaceTarget,
  getNextCell,
  spaceTarget,
  tabTarget,
  typingAdvance,
  wordBounds,
} from "@crossy/engine";
import type { Direction, Grid, Toward } from "@crossy/engine";
import { DEFAULT_NAV_PREFS, type NavPrefs } from "./prefs";

export interface Selection {
  readonly cell: number;
  readonly direction: Direction;
}

export type Mutation =
  | {
      readonly type: "placeLetter";
      readonly cell: number;
      readonly value: string;
      /** Present, and true, only on a pencil write (D33): ink carries no key, as on the wire. */
      readonly pencil?: true;
    }
  | { readonly type: "clearCell"; readonly cell: number };

export interface KeyEffect {
  readonly selection: Selection;
  readonly mutations: readonly Mutation[];
  /** `.` asks the room to flip pencil mode (D33). The mode is the room's local state, never the
   * input map's, so the map only reports the request. */
  readonly togglePencil?: true;
}

export interface InputEnv {
  readonly grid: Grid;
  /** Cells currently rendering non-null (sequenced plus overlay, INV-10). */
  readonly filled: ReadonlySet<number>;
  readonly selection: Selection;
  /** True after completed or abandoned: navigation stays live, mutation freezes
   * locally and never reaches the wire (ROADMAP 2.1d terminal-state rule). */
  readonly frozen: boolean;
  /** Personal navigation prefs, per browser (useNavPrefs). Absent means DEFAULT_NAV_PREFS,
   * the fine-pointer web defaults. The engine takes them as data; the stored values live in the app. */
  readonly prefs?: NavPrefs;
  /** Pencil mode (D33): letters write as guesses. Local to the room, off when it opens. */
  readonly pencil?: boolean;
}

const ASCII_LETTER_OR_DIGIT = /^[A-Z0-9]$/;

/** ASCII-only uppercase (INV-1): map a-z to A-Z, leave every other code point alone. */
function asciiUpper(ch: string): string {
  const code = ch.charCodeAt(0);
  return code >= 97 && code <= 122 ? String.fromCharCode(code - 32) : ch;
}

/** A handled key that does nothing: the frozen-mutation refusal. */
function refused(env: InputEnv): KeyEffect {
  return { selection: env.selection, mutations: [] };
}

/**
 * Map one key press onto the spec's keyboard map. Returns null for keys the map
 * does not handle (Enter, Escape, modifier survivors, non-charset characters), so
 * the caller leaves the browser default alone.
 */
export function keyEffect(
  env: InputEnv,
  key: string,
  shiftKey: boolean,
): KeyEffect | null {
  const { grid, filled, selection } = env;
  const { cell, direction } = selection;

  switch (key) {
    case "ArrowLeft":
      return arrow(env, "across", "backward");
    case "ArrowRight":
      return arrow(env, "across", "forward");
    case "ArrowUp":
      return arrow(env, "down", "backward");
    case "ArrowDown":
      return arrow(env, "down", "forward");
    case "Tab": {
      const target = tabTarget(
        grid,
        direction,
        cell,
        shiftKey ? "backward" : "forward",
        filled,
      );
      return {
        selection: { cell: target.cell, direction: target.direction },
        mutations: [],
      };
    }
    case "Backspace":
    case "Delete": {
      if (env.frozen) return refused(env);
      // Clear in place, step back within the word, or (pref on) move to the previous
      // clue's last cell and take its axis (backspace-step-back.json,
      // backspace-previous-word.json).
      const target = backspaceTarget(
        grid,
        direction,
        cell,
        filled,
        env.prefs ?? DEFAULT_NAV_PREFS,
      );
      return {
        selection: { cell: target.cell, direction: target.direction },
        // Clear wherever it lands; skip the wire no-op when it is already empty.
        mutations: filled.has(target.cell)
          ? [{ type: "clearCell", cell: target.cell }]
          : [],
      };
    }
    case " ": {
      // By default Space clears the current cell and advances one cell forward
      // within the word, clamping at the word end (decision 2.1d-5,
      // space-clear-advance.json); that mutates, so it freezes after a terminal
      // state. With the switch-direction pref it toggles the axis in place and
      // writes nothing, so it stays live like an arrow (space-switch-direction.json).
      const target = spaceTarget(
        grid,
        direction,
        cell,
        env.prefs ?? DEFAULT_NAV_PREFS,
      );
      if (target.clear && env.frozen) return refused(env);
      return {
        selection: { cell: target.cell, direction: target.direction },
        // Skip the wire no-op when the cell is already empty.
        mutations:
          target.clear && filled.has(cell) ? [{ type: "clearCell", cell }] : [],
      };
    }
    case ".":
      // Toggle pencil mode (D33). A finished board takes no writes, so pencil has no meaning
      // there and the key falls through (the endgame's own `.` lives on the solved room).
      if (env.frozen) return null;
      return { selection, mutations: [], togglePencil: true };
    default: {
      if (key.length !== 1) return null;
      const value = asciiUpper(key);
      if (!ASCII_LETTER_OR_DIGIT.test(value)) return null;
      if (env.frozen) return refused(env);
      // The typing op against the board after this keystroke. Whether the cell already
      // rendered a letter decides overwrite (step one cell) versus the prefs' filled-skip
      // and end-of-word rules (typing-advance.json, typing-overwrite.json). A next-clue
      // jump can cross axes, so we take the direction the advance reports.
      const hadLetter = filled.has(cell);
      const filledAfter = new Set(filled);
      filledAfter.add(cell);
      const next = typingAdvance(
        grid,
        direction,
        cell,
        filledAfter,
        hadLetter,
        env.prefs ?? DEFAULT_NAV_PREFS,
      );
      return {
        selection: { cell: next.cell, direction: next.direction },
        // Shift held inverts the mode for this one letter, so a single guess needs no toggle.
        mutations: [
          (env.pencil === true) !== shiftKey
            ? { type: "placeLetter", cell, value, pencil: true }
            : { type: "placeLetter", cell, value },
        ],
      };
    }
  }
}

/**
 * Whether Backspace, pressed again, has a letter left to clear in the cursor's word: one at the
 * cursor, or before it in the word, which Backspace steps back to (backspaceTarget). Letters after
 * the cursor, and the words before it, never count, so a held delete (ui/Keyboard.tsx) empties one
 * word and stops at its start, even with backspace into the previous word on.
 */
export function deleteLeftInWord(env: InputEnv): boolean {
  const { grid, filled, selection, frozen } = env;
  if (frozen || grid.blocks.has(selection.cell)) return false;
  const { start } = wordBounds(grid, selection.direction, selection.cell);
  const stride = selection.direction === "across" ? 1 : grid.cols;
  for (let cell = start; cell <= selection.cell; cell += stride)
    if (filled.has(cell)) return true;
  return false;
}

/** Arrow along the current axis moves one block-skipping cell; across it, toggles
 * the axis without moving (DESIGN section 5; single-cell-advance.json). */
function arrow(env: InputEnv, axis: Direction, toward: Toward): KeyEffect {
  const { grid, selection } = env;
  if (axis !== selection.direction) {
    return {
      selection: { cell: selection.cell, direction: axis },
      mutations: [],
    };
  }
  const next = getNextCell(grid, axis, selection.cell, toward);
  return { selection: { cell: next, direction: axis }, mutations: [] };
}

/**
 * Pointer path 1 and 2 (v2 verbatim): a playable non-current cell moves the cursor
 * and keeps direction; the current cell toggles direction; a block returns null
 * (no-op). Clicks never mutate, so they stay live after a terminal state.
 */
export function cellClick(
  grid: Grid,
  selection: Selection,
  cell: number,
): Selection | null {
  if (grid.blocks.has(cell)) return null;
  if (cell === selection.cell) {
    return {
      cell,
      direction: selection.direction === "across" ? "down" : "across",
    };
  }
  return { cell, direction: selection.direction };
}

/** Pointer path 3: jump to the clue's start unconditionally, set its axis. No
 * first-empty scan runs here; this is neither Tab nor Shift+Tab. */
export function clueClick(clue: {
  readonly direction: Direction;
  readonly cells: readonly number[];
}): Selection {
  return { cell: clue.cells[0] ?? 0, direction: clue.direction };
}

/** The initial position: first playable cell, direction across (DESIGN section 5). */
export function initialSelection(grid: Grid): Selection {
  return {
    cell: getNextCell(grid, "across", -1, "forward"),
    direction: "across",
  };
}
