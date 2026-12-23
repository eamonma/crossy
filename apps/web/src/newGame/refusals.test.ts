// The New game page names an API rejection with one catalog sentence (copy/create.yaml). The map
// is total: every code POST /puzzles can answer with has its key, and anything else reads the one
// for a puzzle that was not added. The limits are args, so the sentences follow the API's caps.
import { describe, expect, it } from "vitest";
import { Copy } from "@crossy/copy/web";
import { rejectionSentence } from "./refusals";

describe("rejectionSentence", () => {
  const cases: [string, string][] = [
    ["VALIDATION", Copy.create.error.invalidPuzzle],
    ["UNKNOWN_FORMAT", Copy.create.error.unknownFormat],
    ["SOLUTION_MISSING", Copy.create.error.solutionMissing],
    ["UNSOLVABLE_CELL", Copy.create.error.unsolvableSquare],
    ["REBUS_TOO_LONG", Copy.create.error.rebusTooLong({ max: 10 })],
    ["OVERSIZE_GRID", Copy.create.error.oversizeGrid({ size: 25 })],
    ["AMBIGUOUS_SOLUTION", Copy.create.error.ambiguousSolution],
    ["DEGENERATE_GRID", Copy.create.error.degenerateGrid],
    ["DIAGRAMLESS", Copy.create.error.diagramless],
    ["FULL_ACCOUNT_REQUIRED", Copy.create.error.fullAccountRequired],
    ["UNAUTHORIZED", Copy.common.errors.unauthorized],
  ];
  for (const [code, sentence] of cases)
    it(`${code} reads its own key`, () => {
      expect(rejectionSentence(code)).toBe(sentence);
    });

  it("any other code reads create.error.notAdded", () => {
    expect(rejectionSentence("INTERNAL")).toBe(Copy.create.error.notAdded);
    expect(rejectionSentence("SOMETHING_NEW")).toBe(Copy.create.error.notAdded);
  });
});
