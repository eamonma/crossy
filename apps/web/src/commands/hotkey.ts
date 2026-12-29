// The menu's keyboard chord and how shortcuts read: Command on a Mac (and an iPad with a
// keyboard), Control elsewhere. Pure: the user agent arrives as an argument.
import { Copy } from "@crossy/copy/web";
import { keycaps, shortcut, shownChords } from "../shortcuts/catalog";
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

/** A chord as a row shows it: ⌘B on a Mac, Ctrl+B elsewhere; a held key says so, as Hold ↩. */
export function shortcutLabel(chord: Chord, mac: boolean): string {
  if (chord.held === true) {
    const key = shortcutLabel({ ...chord, held: false }, mac);
    return Copy.command.shortcut.held({ key });
  }
  const caps = keycaps(chord, mac);
  if (mac || chord.mod !== true) return caps.join("");
  return Copy.command.shortcut.ctrl({ key: caps.slice(1).join("+") });
}

/** The catalog's shortcut with this id as a row shows it: the first of its keys. */
export function shortcutLabelFor(id: string, mac: boolean): string {
  return shortcutLabel(shownChords(shortcut(id))[0]!, mac);
}
