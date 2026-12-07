// The new game page names an API rejection with one catalog sentence (copy/create.yaml). The map
// is total: every code the ingestion ACL and POST /games send has its key, and anything else
// reads the generic start failure. The limits are args, so the sentences follow the API's caps.
import { describe, expect, it } from "vitest";
import { Copy } from "@crossy/copy/web";
import { byline, rejectionSentence } from "./CreateGame";

describe("byline", () => {
  it("names both people in one message when the puzzle has an author and an editor", () => {
    expect(byline("Ada", "Bo")).toBe(
      Copy.create.preview.byBoth({ author: "Ada", editor: "Bo" }),
    );
  });

  it("names whichever one the puzzle has", () => {
    expect(byline("Ada", null)).toBe(
      Copy.create.preview.byAuthor({ author: "Ada" }),
    );
    expect(byline(null, "Bo")).toBe(
      Copy.create.preview.byEditor({ editor: "Bo" }),
    );
  });

  it("is empty when the puzzle names neither", () => {
    expect(byline(null, null)).toBe("");
  });
});

describe("rejectionSentence", () => {
  const cases: [string, string][] = [
    ["VALIDATION", Copy.create.error.invalidPuzzle],
    ["UNSOLVABLE_CELL", Copy.create.error.unsolvableSquare],
    ["REBUS_TOO_LONG", Copy.create.error.rebusTooLong({ max: 10 })],
    ["OVERSIZE_GRID", Copy.create.error.oversizeGrid({ size: 25 })],
    ["AMBIGUOUS_SOLUTION", Copy.create.error.ambiguousSolution],
    ["DEGENERATE_GRID", Copy.create.error.degenerateGrid],
    ["DIAGRAMLESS", Copy.create.error.diagramless],
    ["FULL_ACCOUNT_REQUIRED", Copy.create.error.fullAccountRequired],
    ["UNAUTHORIZED", Copy.create.error.unauthorized],
  ];
  for (const [code, sentence] of cases)
    it(`${code} reads its own key`, () => {
      expect(rejectionSentence(code)).toBe(sentence);
    });

  it("any other code reads create.error.unknown", () => {
    expect(rejectionSentence("INTERNAL")).toBe(Copy.create.error.unknown);
    expect(rejectionSentence("SOMETHING_NEW")).toBe(Copy.create.error.unknown);
  });
});
