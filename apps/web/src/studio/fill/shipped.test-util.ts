// The filler on the shipped word list, for a test about a real run.
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { decodeWordList, explainStep, WORD_LISTS } from "@crossy/fill";
import type { StepAnswer, StepRequest } from "@crossy/studio-desk";

let lexicon: ReturnType<typeof decodeWordList>["lexicon"] | null = null;

export const shippedLexicon = () =>
  (lexicon ??= decodeWordList(
    gunzipSync(
      readFileSync(
        new URL(
          `../../../../../packages/fill/words/${WORD_LISTS[0]!.file}`,
          import.meta.url,
        ),
      ),
    ),
  ).lexicon);

export const explainShipped = (request: StepRequest): StepAnswer =>
  explainStep(shippedLexicon(), request);
