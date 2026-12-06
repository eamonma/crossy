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
//  - backspaceIntoPreviousWord (web default OFF, the NYT desktop default; iOS and Android
//    default ON): Backspace on an empty first square moves to the end of the previous clue
//    and clears that square. Off, it stops at the start of the word.
import type { EndOfWord, NavigationPrefs } from "@crossy/engine";

export type { EndOfWord };

/** The web's navigation preference record: the engine's, unchanged. */
export type NavPrefs = NavigationPrefs;

/**
 * The web defaults. Skip-filled and end-of-word match the engine defaults the vectors assume.
 * Backspace into previous word is off on web for now, as on the NYT desktop player; a
 * follow-up turns it on for touch-primary devices.
 */
export const DEFAULT_NAV_PREFS: NavPrefs = {
  skipFilledInWord: true,
  endOfWord: "first-blank",
  backspaceIntoPreviousWord: false,
};
