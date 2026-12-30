// The clue book as the clue screens read it: clues this maker has used, by answer, offered again when
// the answer comes back (ARCHITECTURE.md, section 6.2). Where it is kept is the platform's. In the
// interface these are "saved clues".
import { plainText } from "@crossy/clues";
import type { AnswerRecord, Letters, TextPart } from "@crossy/clues";

export interface SavedClue {
  /** Styled text. A reference is kept as words: a number means nothing in the next puzzle. */
  readonly parts: readonly TextPart[];
  /** The puzzle it was written for; empty when that had no title. */
  readonly puzzle: string;
  /** The day it was saved, as an ISO date. */
  readonly at: string;
}
export interface ClueBookState {
  readonly clues: Readonly<Record<Letters, readonly SavedClue[]>>;
  readonly count: number;
  /** Why the device is not keeping them. They last only while the page is open. */
  readonly failed: "full" | "unavailable" | null;
}
export interface ClueBook {
  read(): ClueBookState;
  subscribe(listener: () => void): () => void;
  save(letters: Letters, clue: SavedClue): "saved" | "known" | "failed";
  remove(letters: Letters, index: number): void;
}

/** A saved clue's words. */
export const savedText = (parts: readonly TextPart[]): string =>
  plainText([...parts], () => undefined);

/** Saved clues for an answer, newest first, without the ones it already has. */
export function offersFrom(
  book: ClueBookState,
  letters: Letters,
  record: AnswerRecord | undefined,
): readonly SavedClue[] {
  const have = new Set(
    record?.clues.map((c) => plainText(c.parts, () => undefined).trim()),
  );
  const saved = Object.hasOwn(book.clues, letters) ? book.clues[letters]! : [];
  return saved.filter((c) => !have.has(savedText(c.parts).trim())).toReversed();
}
