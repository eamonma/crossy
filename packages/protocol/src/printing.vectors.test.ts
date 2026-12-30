// Where a room says its puzzle came from, and who is offered Print (vectors/printing/from.json,
// PROTOCOL.md section 12).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { offersPrint, puzzleFromOf } from "./printing";
import type { PuzzleFrom } from "./printing";

const cases = JSON.parse(
  readFileSync(
    new URL("../../../vectors/printing/from.json", import.meta.url),
    "utf8",
  ),
) as {
  name: string;
  given: {
    source: unknown;
    publisher: string | null;
    addedBy: string | null;
    reader: string;
  };
  then: { puzzleFrom: PuzzleFrom; offersPrint: boolean };
}[];

describe("vectors/printing/from.json", () => {
  for (const { name, given, then } of cases)
    it(name, () => {
      const from = puzzleFromOf(given);
      expect(from).toEqual(then.puzzleFrom);
      expect(offersPrint(from)).toBe(then.offersPrint);
    });

  it("a server that does not say, or says a kind nobody knows, offers no Print but to whoever added it", () => {
    expect(offersPrint(undefined)).toBe(false);
    expect(offersPrint(null)).toBe(false);
    const newer = { kind: "library", publisher: null } as unknown as PuzzleFrom;
    expect(offersPrint({ ...newer, addedByYou: false })).toBe(false);
    expect(offersPrint({ ...newer, addedByYou: true })).toBe(true);
  });
});
