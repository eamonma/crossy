import { describe, expect, it } from "vitest";
import { batches, gotOf, half, readAnswers } from "./measure";

const item = (key: string, letters: string) => ({
  key,
  letters,
  text: `Clue ${key}`,
});

describe("half the letters", () => {
  it("are every other one, the same ones for every clue of an answer", () => {
    expect(["S_A_E_R_W", "_C_R_C_O_"]).toContain(half("SCARECROW"));
    expect(half("BARN")).toBe(half("BARN"));
    expect(half("BARN")).toMatch(/^(B_R_|_A_N)$/);
  });
});

describe("batches", () => {
  const items = Array.from({ length: 100 }, (_, i) => item(`${i}A.0`, "BARN"));
  it("hold every clue once and are of one size, mixed so that no batch is a corner of the board", () => {
    const got = batches(items, 30);
    expect(got).toHaveLength(4);
    expect(got.map((b) => b.length)).toEqual([25, 25, 25, 25]);
    expect(new Set(got.flat().map((x) => x.key)).size).toBe(100);
    expect(got[0]!.map((x) => x.key)).not.toEqual(
      items.slice(0, 25).map((x) => x.key),
    );
    expect(batches(items, 30)).toEqual(got);
  });
  it("two choices for one entry are never side by side", () => {
    const pairs = Array.from({ length: 40 }, (_, i) =>
      item(`${i >> 1}A.${i % 2}`, "BARN"),
    );
    for (const batch of batches(pairs, 50))
      batch.slice(1).forEach((x, i) => {
        expect(x.key.split(".")[0]).not.toBe(batch[i]!.key.split(".")[0]);
      });
  });
});

describe("how a clue did", () => {
  const two = [
    item("1A.0", "BARN"),
    item("2A.0", "GOAT"),
    item("3A.0", "SCARECROW"),
  ];
  it("reads answers by number, in squares' letters", () => {
    expect(readAnswers({ 1: "barn", 2: "ram", 3: "Scare crow" }, two)).toEqual({
      "1A.0": "BARN",
      "2A.0": "RAM",
      "3A.0": "SCARECROW",
    });
  });
  it("once, with letters, or not even then", () => {
    const cold = { "1A.0": "BARN", "2A.0": "RAM", "3A.0": "" };
    const helped = { "1A.0": "BARN", "2A.0": "GOAT", "3A.0": "SCARECOPS" };
    expect(two.map((x) => gotOf(x, cold, helped))).toEqual([
      "once",
      "letters",
      "hard",
    ]);
  });
  it("nothing, for a clue that was never put to the solver", () => {
    expect(gotOf(two[0]!, {}, { "1A.0": "BARN" })).toBeNull();
    expect(gotOf(two[0]!, { "1A.0": "RAMS" }, {})).toBeNull();
    // One that came at once needs no letters.
    expect(gotOf(two[0]!, { "1A.0": "BARN" }, {})).toBe("once");
  });
  it("a reply with most of its numbers missing is no measure", () => {
    expect(readAnswers({ 1: "barn" }, two)).toBeNull();
    expect(readAnswers(null, two)).toBeNull();
  });
});
