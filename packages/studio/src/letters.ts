import type { Letters } from "@crossy/protocol/studio";

/** The letters a written answer spells: "ice cream" is ICECREAM. ASCII only (INV-1). */
export function lettersOf(written: string): Letters {
  return written
    .replace(/[a-z]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 32))
    .replace(/[^A-Z0-9]/g, "");
}

/** One square's letters: PROTOCOL.md section 4's values. */
export const FILL_PATTERN = /^[A-Z0-9]{1,10}$/;
/** What an answer record is kept under, and what an excluded word is. */
export const isLetters = (value: string): value is Letters =>
  /^[A-Z0-9]{2,}$/.test(value) && value.length <= LIMITS.letters;

/** The most a document holds (check D10). Generous: they stop a runaway file, not a maker. */
export const LIMITS = {
  /** Rows and columns. */
  side: 50,
  /** An entry of 50 rebus squares. */
  letters: 500,
  line: 200,
  clue: 1_000,
  paragraph: 5_000,
  notes: 50_000,
  clues: 100,
  answers: 5_000,
  excluded: 20_000,
  wordLists: 20,
  id: 64,
  /** What is kept of a file, written out as JSON, and how deep it goes. */
  kept: 200_000,
  keptDepth: 12,
} as const;

/** Cut to a length, never through the middle of a character. */
export function cut(text: string, length: number): string {
  if (text.length <= length) return text;
  const last = text.charCodeAt(length - 1);
  return text.slice(0, last >= 0xd800 && last <= 0xdbff ? length - 1 : length);
}
