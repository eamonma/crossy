import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { answersIn } from "../grids";
import { openBuilder, readWordStore } from "./index";
import type { Builder, WordStore } from "./index";

describe("the builder's threads on the whole list", () => {
  let words: WordStore;
  let builder: Builder;
  beforeAll(async () => {
    words = await readWordStore();
    builder = openBuilder(words.packed);
  });
  afterAll(() => builder.close());

  it("holds only words that score well or that a dictionary knows", async () => {
    expect(words.scoreOf("ZEBRA")).not.toBeNull();
    const weak = "CUTSONE";
    expect(words.scoreOf(weak) ?? 100).toBeGreaterThanOrEqual(
      (await words.define(weak))?.found ? 50 : 60,
    );
  });

  it("holds a name only when the list scores it high: LAHTI is a dull way to fill a corner", async () => {
    expect(words.scoreOf("LAHTI")).toBeNull();
    expect(words.scoreOf("PIXAR")).toBeGreaterThanOrEqual(80);
    // A word that is also somebody's name is a word.
    expect(words.scoreOf("REED")).not.toBeNull();
  });

  it("two searches at once take turns, and each gets grids with its own answers", async () => {
    const ask = (entries: string[]) =>
      builder.build({
        size: 9,
        sets: [{ entries, leaveOut: ["ERA", "ONE"] }],
        seed: 1,
        ms: 1500,
        mostBlack: 18,
      });
    const heard: number[] = [];
    const [first, second] = await Promise.all([
      ask(["TRACTOR", "HAYLOFT"]).then((x) => (heard.push(1), x)),
      ask(["SUNDIAL", "TEAPOTS"]).then((x) => (heard.push(2), x)),
    ]);
    expect(heard).toEqual([1, 2]);
    for (const { rows } of first) expect(answersIn(rows)).toContain("TRACTOR");
    for (const { rows } of second) {
      expect(answersIn(rows)).toContain("SUNDIAL");
      expect(answersIn(rows)).not.toContain("ERA");
    }
    expect(first.length).toBeGreaterThan(0);
    expect(second.length).toBeGreaterThan(0);
  });
});
