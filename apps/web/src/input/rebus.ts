// The rebus entry (design/solve/REBUS.md): several letters composed for one square, as pure state
// the room holds while it is open. It opens holding what the square holds, selected, so the first
// letter replaces it and Backspace clears it, as any text field does. Letters grow it to the wire's
// cap of 10 (PROTOCOL.md section 3). Every way out but Escape and emptying it writes what it shows;
// an entry that ends where it began writes nothing, so opening one by accident costs nothing.

/** The wire's value cap (PROTOCOL.md section 3): 1 to 10 characters. */
export const REBUS_CAP = 10;

export interface RebusEntry {
  /** The square being composed for. */
  readonly cell: number;
  /** What the square held when the entry opened; empty for an empty square. */
  readonly seed: string;
  /** What the entry shows, ASCII uppercase A-Z0-9. */
  readonly letters: string;
  /** The opening value is selected: the next letter replaces it, Backspace clears it. */
  readonly selected: boolean;
}

const VALUE_CHAR = /^[A-Z0-9]$/;

/** ASCII-only uppercase (INV-1). */
function asciiUpper(ch: string): string {
  const code = ch.charCodeAt(0);
  return code >= 97 && code <= 122 ? String.fromCharCode(code - 32) : ch;
}

/** Open an entry on `cell`, holding `value` (the square's rendered value, or null). */
export function openRebus(cell: number, value: string | null): RebusEntry {
  const seed = value ?? "";
  return { cell, seed, letters: seed, selected: seed !== "" };
}

/**
 * A typed character. Outside A-Z0-9 it is ignored and the entry comes back unchanged. At the cap
 * it is refused: "full", so the room can say so (R9).
 */
export function rebusLetter(
  entry: RebusEntry,
  ch: string,
): RebusEntry | "full" {
  if (ch.length !== 1) return entry;
  const glyph = asciiUpper(ch);
  if (!VALUE_CHAR.test(glyph)) return entry;
  if (entry.selected) return { ...entry, letters: glyph, selected: false };
  if (entry.letters.length >= REBUS_CAP) return "full";
  return { ...entry, letters: entry.letters + glyph };
}

/** Backspace: clears a selected value, trims one letter, or (already empty) closes: null. */
export function rebusBackspace(entry: RebusEntry): RebusEntry | null {
  if (entry.selected) return { ...entry, letters: "", selected: false };
  if (entry.letters === "") return null;
  return { ...entry, letters: entry.letters.slice(0, -1) };
}

/** A tap or click on the entry itself: keep the opening value and add to it (R18). */
export function rebusKeep(entry: RebusEntry): RebusEntry {
  return entry.selected ? { ...entry, selected: false } : entry;
}

/** What leaving the entry writes: its letters, or nothing when it is empty or unchanged (R14). */
export function rebusWrite(
  entry: RebusEntry,
): { readonly cell: number; readonly value: string } | null {
  if (entry.letters === "" || entry.letters === entry.seed) return null;
  return { cell: entry.cell, value: entry.letters };
}
