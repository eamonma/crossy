// Servers send codes, clients own wording (docs/design/copy-catalog.md §9): a refused
// `POST /puzzles` reaches the popup and the pill as the API's stable code, never its prose.
import * as Copy from "@crossy/copy/extension";
import { describe, expect, it } from "vitest";
import { rejectionSentence } from "./rejection";

// Every code `POST /puzzles` can answer with (apps/api/src/puzzles/routes.ts, the auth
// middleware, the ingest dispatch and ACL, and app.onError), with the sentence it reads.
const KNOWN: readonly (readonly [string, string])[] = [
  ["UNAUTHORIZED", Copy.common.errors.unauthorized],
  ["FULL_ACCOUNT_REQUIRED", Copy.common.errors.fullAccountRequired],
  ["VALIDATION", Copy.create.error.invalidPuzzle],
  ["UNKNOWN_FORMAT", Copy.create.error.unknownFormat],
  ["SOLUTION_MISSING", Copy.create.error.solutionMissing],
  ["DIAGRAMLESS", Copy.create.error.diagramless],
  ["OVERSIZE_GRID", Copy.create.error.oversizeGrid({ size: 25 })],
  ["DEGENERATE_GRID", Copy.create.error.degenerateGrid],
  ["REBUS_TOO_LONG", Copy.create.error.rebusTooLong({ max: 10 })],
  ["UNSOLVABLE_CELL", Copy.create.error.unsolvableSquare],
  ["AMBIGUOUS_SOLUTION", Copy.create.error.ambiguousSolution],
  ["INTERNAL", Copy.common.errors.unknown],
];

describe("rejectionSentence", () => {
  for (const [code, sentence] of KNOWN)
    it(`reads the catalog for ${code}`, () => {
      expect(rejectionSentence(code)).toBe(sentence);
    });

  it("gives every rejection of the puzzle itself a sentence of its own", () => {
    const sentences = KNOWN.map(([code]) => rejectionSentence(code));
    expect(new Set(sentences).size).toBe(KNOWN.length);
  });

  it("falls back to one sentence for a code it does not know, or a bare HTTP status", () => {
    for (const code of ["RATE_LIMITED", "HTTP_502", "SOMETHING_NEW", ""])
      expect(rejectionSentence(code)).toBe(Copy.common.errors.unknown);
  });
});
