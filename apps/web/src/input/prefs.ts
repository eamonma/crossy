// Personal navigation preferences on web: per-device, client-local choices that shape where
// the cursor lands after a keystroke. They never cross the wire. The rules they steer live in
// packages/engine (typingAdvance, backspaceTarget), which takes the whole record as data
// (INV-9) and is pinned by the navigation vectors; this module only names the web's record
// and its platform defaults. The Swift and Kotlin twins keep their defaults in their settings
// stores (NavigationSettingsStore).
//
// The three dimensions (DESIGN §5):
//  - skipFilledInWord (default ON, the NYT default): typing into an empty square advances to
//    the next EMPTY square of the word. OFF advances to the immediately next square. An
//    overwrite steps one square either way (owner ruling 2026-12-05).
//  - endOfWord (default "first-blank"): where forward typing goes when the word has no square
//    left ahead. "first-blank" wraps to the word's first blank, staying on the square just
//    typed when the word is full; "next-clue" moves to the next clue in Tab order.
//  - backspaceIntoPreviousWord (web default follows the device, as the NYT player's does: ON
//    when the primary pointer is coarse, OFF otherwise; iOS and Android default ON): Backspace
//    on an empty first square moves to the end of the previous clue and clears that square.
//    Off, it stops at the start of the word.
//  - space (default "clear-and-advance" on every platform): Space clears the square and steps
//    forward in the word. "switch-direction" toggles across/down in place and writes nothing,
//    as the NYT player does (owner ruling 2026-12-15).
//  - skipFinishedClues (default ON on every platform): Tab, Shift+Tab and End of word: Next clue
//    pass over clues whose squares are all filled. OFF takes the adjacent clue, full or not
//    (owner ruling 2026-12-19).
import type { EndOfWord, NavigationPrefs, SpaceBehavior } from "@crossy/engine";

export type { EndOfWord, SpaceBehavior };

/** The web's Solving preferences: the engine's navigation record, and what steers the board and
 * not the cursor, which the engine never reads. */
export interface NavPrefs extends NavigationPrefs {
  /** Whether the board makes room for a clue that names another (design/solve/SALIENCE.md Y4).
   * On by default on every platform. */
  readonly makeRoom: boolean;
}

/**
 * The web defaults on a fine pointer (and wherever the device is unknown): the engine defaults
 * the vectors assume, Backspace into previous word off, as on the NYT desktop player.
 */
export const DEFAULT_NAV_PREFS: NavPrefs = {
  skipFilledInWord: true,
  endOfWord: "first-blank",
  backspaceIntoPreviousWord: false,
  space: "clear-and-advance",
  skipFinishedClues: true,
  makeRoom: true,
};

/**
 * The defaults for this device. Only Backspace into previous word depends on it: on when the
 * primary pointer is coarse (a phone or tablet, the NYT mobile default), off otherwise. The
 * caller reads the device; this stays pure, and the engine never sees anything but the record.
 */
export function navPrefsDefaultsFor(device: {
  readonly coarsePointer: boolean;
}): NavPrefs {
  return device.coarsePointer
    ? { ...DEFAULT_NAV_PREFS, backspaceIntoPreviousWord: true }
    : DEFAULT_NAV_PREFS;
}
