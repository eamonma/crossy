// Go to clue's search, pure. A clue reference names clues by number and maybe direction: the
// short label ("14a", "14A"), the direction's name or a prefix of it ("14 across", "14 acr"), or
// a bare number for both directions. Anything else matches words from the clue's text: every
// word must appear, in any order. The direction words come from the copy catalog, so the
// search speaks the same language as the clue labels. Casing folds ASCII only (INV-1).
import { Copy } from "@crossy/copy/web";
import type { Direction } from "@crossy/engine";
import type { Clue } from "../domain/types";

/** Lowercase A to Z and nothing else (INV-1: no locale-aware casing). */
function asciiLower(s: string): string {
  return s.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32));
}

/** How a direction can be typed: its full name and its one-letter tag, lowercased. */
export type ClueWords = Readonly<
  Record<Direction, { name: string; letter: string }>
>;

/** The direction words, read from the catalog's clue labels. */
export function clueWords(): ClueWords {
  const of = (direction: Direction): { name: string; letter: string } => ({
    name: asciiLower(Copy.solve.direction.name({ direction })),
    letter: asciiLower(
      Copy.solve.clueTag({ number: 0, direction }).replace(/[0-9]/g, ""),
    ),
  });
  return { across: of("across"), down: of("down") };
}

export interface ClueRef {
  number: number;
  /** Null for a bare number: both directions. */
  direction: Direction | null;
}

/** The reference a search names, or null when it is not one. */
export function parseClueRef(search: string, words: ClueWords): ClueRef | null {
  const m = /^(\d+)\s*-?\s*(\S*)$/.exec(asciiLower(search.trim()));
  if (m === null) return null;
  const number = Number(m[1]);
  const suffix = m[2] ?? "";
  if (suffix === "") return { number, direction: null };
  for (const direction of ["across", "down"] as const) {
    const { name, letter } = words[direction];
    if (suffix === letter || name.startsWith(suffix))
      return { number, direction };
  }
  return null;
}

/** Whether a clue answers the search: by reference, or by every word of its text. */
export function matchClue(
  clue: Clue,
  search: string,
  words: ClueWords,
): boolean {
  const ref = parseClueRef(search, words);
  if (ref !== null) {
    return (
      clue.number === ref.number &&
      (ref.direction === null || clue.direction === ref.direction)
    );
  }
  const text = asciiLower(clue.text ?? "");
  const terms = asciiLower(search)
    .split(/\s+/)
    .filter((t) => t !== "");
  return terms.length > 0 && terms.every((t) => text.includes(t));
}
