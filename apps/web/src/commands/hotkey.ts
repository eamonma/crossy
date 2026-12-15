// The menu's keyboard chord and how shortcuts read: Command on a Mac (and an iPad with a
// keyboard), Control elsewhere. Pure: the user agent arrives as an argument.
import { Copy } from "@crossy/copy/web";
import { keycaps } from "../shortcuts/catalog";
import { SHELL_CHORDS, matchesChord } from "../shortcuts/chords";
import type { Chord } from "../shortcuts/chords";

export { isMacPlatform } from "../shortcuts/chords";

interface KeyPress {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

/** ⌘K on a Mac, Ctrl+K elsewhere, with no other modifier (the catalog's chord). */
export function isCommandMenuKey(e: KeyPress, mac: boolean): boolean {
  return matchesChord(e, SHELL_CHORDS.commandMenu, mac);
}

/** A modifier chord as a row shows it: ⌘B on a Mac, Ctrl+B elsewhere. */
export function shortcutLabel(chord: Chord, mac: boolean): string {
  const caps = keycaps(chord, mac);
  if (mac || chord.mod !== true) return caps.join("");
  return Copy.command.shortcut.ctrl({ key: caps.slice(1).join("+") });
}
