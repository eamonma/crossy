// A key chord as data, and the shell's modifier chords. The handlers that take these chords
// (the command menu, the sidebar, the shortcuts dialog, Settings) match against these values, and
// the catalog lists these same values, so a hint and its handler read one definition. Pure and
// dependency-free, so the shadcn sidebar can import it without pulling the copy table along.

/** One way to press a shortcut. `key` is KeyboardEvent.key, or a class of keys: "A-Z", "0-9". */
export interface Chord {
  readonly key: string;
  /** KeyboardEvent.code, for a key whose `key` is not the same everywhere: with Shift held the
   *  comma key says < on a US keyboard and ; on a German one. Either one is the key. */
  readonly code?: string;
  /** Command on a Mac, Control elsewhere. */
  readonly mod?: boolean;
  readonly shift?: boolean;
  /** The shortcut acts while the key is held, not on a press. */
  readonly held?: boolean;
  /** Another character of a key already listed (< is Shift and ,): taken, never drawn. */
  readonly alias?: boolean;
}

/** The letter and digit keys as one entry. */
export const LETTERS = "A-Z";
export const DIGITS = "0-9";

export const SHELL_CHORDS = {
  commandMenu: { key: "k", mod: true },
  sidebar: { key: "b", mod: true },
  shortcuts: { key: "/", mod: true },
  settings: { key: ",", code: "Comma", mod: true, shift: true },
} as const satisfies Record<string, Chord>;

/** True where the platform's modifier is Command. */
export function isMacPlatform(userAgent: string): boolean {
  return /Mac|iPhone|iPad|iPod/.test(userAgent);
}

interface KeyPress {
  key: string;
  code?: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

/** ASCII-only lowercase (INV-1): a-z folding, nothing locale-aware. */
function asciiLower(s: string): string {
  return s.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32));
}

/** Whether a press is of the chord's own key, whatever is held with it. A `code` names a sign's key,
 *  so where that key types a letter (Dvorak's W is on the comma key) the press is the letter's. */
export function isChordKey(
  press: { readonly key: string; readonly code?: string | undefined },
  chord: Chord,
): boolean {
  if (asciiLower(press.key) === asciiLower(chord.key)) return true;
  return (
    chord.code !== undefined &&
    press.code === chord.code &&
    !/^[A-Za-z]$/.test(press.key)
  );
}

/** Whether a key press is a modifier chord: the platform's modifier and no other, Shift as given. */
export function matchesChord(e: KeyPress, chord: Chord, mac: boolean): boolean {
  if (!isChordKey(e, chord)) return false;
  if (e.altKey || e.shiftKey !== (chord.shift === true)) return false;
  if (chord.mod !== true) return !e.metaKey && !e.ctrlKey;
  return mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
}

/** A chord as aria-keyshortcuts spells it: Meta+K on a Mac, Control+K elsewhere. */
export function ariaKeyShortcuts(chord: Chord, mac: boolean): string {
  const parts: string[] = [];
  if (chord.mod === true) parts.push(mac ? "Meta" : "Control");
  if (chord.shift === true) parts.push("Shift");
  parts.push(
    chord.key.length === 1
      ? chord.key.replace(/[a-z]/g, (c) =>
          String.fromCharCode(c.charCodeAt(0) - 32),
        )
      : chord.key,
  );
  return parts.join("+");
}
