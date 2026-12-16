// The web's reader of a typed TV code, held to the code cases of vectors/party/seat.json
// (PROTOCOL.md §12b "Reading a code"): every reader of a code, the API and each client before it
// sends, applies the one rule.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { nextSquares, readScreenCode, squaresOf } from "./screenCode";

interface CodeCase {
  readonly name: string;
  readonly when: { readonly code?: string };
  readonly then: { readonly code?: string; readonly invalid?: true };
}

const here = dirname(fileURLToPath(import.meta.url));
const CASES = (
  JSON.parse(
    readFileSync(
      resolve(here, "../../../../../vectors/party/seat.json"),
      "utf8",
    ),
  ) as CodeCase[]
).filter((c) => typeof c.when.code === "string");

describe("seat.json code cases: the web reads a TV code as every reader does", () => {
  it("has the vector's code cases (a load that comes back empty fails)", () => {
    expect(CASES.length).toBe(17);
  });

  it.each(CASES.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    const read = readScreenCode(c.when.code!);
    if (c.then.invalid) expect(read).toBeNull();
    else expect(read).toBe(c.then.code);
  });
});

describe("the six squares keep what a code can hold, as it is typed", () => {
  it("INV-1: lower case is raised by ASCII rules only, and characters no code uses are dropped", () => {
    expect(squaresOf("ab3")).toBe("AB3");
    // O, I, 0, 1, 2, 5, 6, 8 are never in a code; neither is a dotless or dotted i.
    expect(squaresOf("O0I1258 6ı")).toBe("");
    expect(squaresOf("x-y z")).toBe("XYZ");
  });

  it("§12b: a whole code, pasted with its dash or as the TV's link, is read by the one rule", () => {
    expect(squaresOf(" abc-347 ")).toBe("ABC347");
    expect(squaresOf("https://tv.crossy.party/tv/abc347")).toBe("ABC347");
  });

  it("§12b: any other link is no code, so it fills nothing", () => {
    expect(squaresOf("https://example.com/ABC347")).toBe("");
  });

  it("stops at six", () => {
    expect(squaresOf("ABCDEFGHJK")).toBe("ABCDEF");
  });

  it("a refused code stands until the next key, which starts over", () => {
    // Typed one more: the new key is the first square.
    expect(nextSquares("ABC347Q", "ABC347", true)).toBe("Q");
    // Backspace clears the whole refused code.
    expect(nextSquares("ABC34", "ABC347", true)).toBe("");
    // A fresh paste over it is read whole.
    expect(nextSquares("XYZ479", "ABC347", true)).toBe("XYZ479");
  });

  it("an unrefused code edits as typed", () => {
    expect(nextSquares("ABC3", "ABC", false)).toBe("ABC3");
    expect(nextSquares("AB", "ABC", false)).toBe("AB");
  });
});
