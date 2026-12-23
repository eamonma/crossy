// The filler on the shipped word list, for a test about a real run.
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { decodeWordList, explainStep, WORD_LISTS } from "@crossy/fill";
import type { StepAnswer, StepRequest } from "../contracts/fill";

let lexicon: ReturnType<typeof decodeWordList>["lexicon"] | null = null;

export function explainShipped(request: StepRequest): StepAnswer {
  lexicon ??= decodeWordList(
    gunzipSync(
      readFileSync(
        new URL(
          `../../../../../packages/fill/words/${WORD_LISTS[0]!.file}`,
          import.meta.url,
        ),
      ),
    ),
  ).lexicon;
  return explainStep(lexicon, request);
}
