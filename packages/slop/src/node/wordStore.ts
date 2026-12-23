// The word list and the definitions, read from disk once. The builder gets a stricter list than the
// Studio's: a word scored 60 or more, or one a dictionary knows.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { gunzipSync } from "node:zlib";
import type { DefinitionSource } from "@crossy/definitions";
import { createLocalDefinitionSource } from "@crossy/definitions/local";
import { decodeWordList, WORD_LISTS } from "@crossy/fill";

/** A score that stands by itself. */
const GOOD_SCORE = 60;

/** The list as bytes, in the form every thread can be handed. */
export interface PackedWords {
  readonly letters: Uint8Array;
  readonly lengths: Uint8Array;
  readonly scores: Uint8Array;
  readonly crude: Uint8Array;
}

export interface WordStore {
  readonly packed: PackedWords;
  readonly define: DefinitionSource["lookup"];
  /** The list's own score, or null for a word it does not have. */
  readonly scoreOf: (word: string) => number | null;
}

export async function readWordStore(): Promise<WordStore> {
  const file = createRequire(import.meta.url).resolve(
    `@crossy/fill/words/${WORD_LISTS[0]!.file}`,
  );
  const { lexicon } = decodeWordList(gunzipSync(readFileSync(file)));
  const definitions = createLocalDefinitionSource();
  const kept: { word: string; score: number; crude: number }[] = [];
  for (const table of lexicon.tables.values())
    for (let i = 0; i < table.n; i += 1) {
      const word = String.fromCharCode(
        ...table.letters
          .subarray(i * table.L, (i + 1) * table.L)
          .map((letter) => letter + 65),
      );
      const score = table.scores[i]!;
      if (score < GOOD_SCORE && !(await definitions.lookup(word))?.found)
        continue;
      const crude = (table.crude[i >>> 5]! >>> (i & 31)) & 1;
      kept.push({ word, score, crude });
    }
  // ASCII order, which is what the builder's index is made from.
  kept.sort((a, b) => (a.word < b.word ? -1 : 1));
  const scores = new Map(kept.map(({ word, score }) => [word, score]));
  return {
    packed: {
      letters: Uint8Array.from(
        kept.flatMap(({ word }) => [...word].map((c) => c.charCodeAt(0) - 65)),
      ),
      lengths: Uint8Array.from(kept, ({ word }) => word.length),
      scores: Uint8Array.from(kept, ({ score }) => score),
      crude: Uint8Array.from(kept, ({ crude }) => crude),
    },
    define: (letters) => definitions.lookup(letters),
    scoreOf: (word) => scores.get(word) ?? null,
  };
}
