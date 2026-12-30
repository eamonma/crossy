// The word list autofill uses, by name, and the filler's own name: a run records both.
import { WORD_LISTS } from "@crossy/fill";
import type { WordListRef } from "../contracts/document";

export { FILLER } from "@crossy/fill";
export const WORD_LIST = WORD_LISTS[0]!;
/** What a puzzle uses until its maker picks lists of their own. */
export const DEFAULT_LISTS: readonly WordListRef[] = [
  { id: WORD_LIST.id, version: WORD_LIST.version },
];
