// The word lists the Studio offers (design/studio/ARCHITECTURE.md, section 6.1). A list's file is
// in `words/`, beside its licence. scripts/build-word-list.ts makes the file and prints the
// numbers here; wordLists.test.ts holds the two together.
import type { WordListRef } from "./types";

export interface WordListInfo extends WordListRef {
  name: string;
  /** Under `@crossy/fill/words/`. */
  file: string;
  words: number;
  minScore: number;
  maxScore: number;
  /** SHA-256 of the file. */
  sha256: string;
  licence: "MIT";
  copyright: string;
  source: string;
}

export const WORD_LISTS: readonly WordListInfo[] = [
  {
    id: "cwl",
    version: "2024-01-07",
    name: "Collaborative Word List",
    file: "cwl-2024-01-07.words",
    words: 248_615,
    minScore: 50,
    maxScore: 100,
    sha256: "02700bf662a2271c4d6c9944b4e8370a58dc24bbd6fd99e64d38f31dbe61e2cf",
    licence: "MIT",
    copyright: "Copyright (c) 2021 Crossword-Nexus",
    source: "https://github.com/Crossword-Nexus/collaborative-word-list",
  },
];

export function wordListFor(ref: WordListRef): WordListInfo | null {
  return (
    WORD_LISTS.find((l) => l.id === ref.id && l.version === ref.version) ?? null
  );
}
