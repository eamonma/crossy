import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { answersIn } from "../grids";
import { openBuilder, readWordStore } from "./index";
import type { Builder, WordStore } from "./index";

describe("a thread that stops by itself", () => {
  it("is told of once, whether or not a search is on, and closing the builder is not that", async () => {
    let broke = 0;
    const nothing = { letters: null } as unknown as WordStore["packed"];
    const builder = openBuilder(nothing, 2, () => (broke += 1));
    await expect.poll(() => broke, { timeout: 20_000 }).toBe(1);
    await builder.close();
    expect(broke).toBe(1);

    const empty = new Uint8Array();
    const well = openBuilder(
      { letters: empty, lengths: empty, scores: empty, crude: empty },
      1,
      () => (broke += 1),
    );
    await well.close();
    expect(broke).toBe(1);
  });
});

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
    const ask = (entries: string[], ms: number) =>
      builder.build({
        size: 9,
        sets: [{ entries, leaveOut: ["ERA", "ONE"] }],
        seed: 1,
        ms,
        mostBlack: 18,
      });
    // How soon a grid turns up is the machine's speed, which is not what this is about: a busy one gets
    // longer.
    const both = async (ms: number) => {
      const heard: number[] = [];
      const [first, second] = await Promise.all([
        ask(["TRACTOR", "HAYLOFT"], ms).then((x) => (heard.push(1), x)),
        ask(["SUNDIAL", "TEAPOTS"], ms).then((x) => (heard.push(2), x)),
      ]);
      return { heard, first, second };
    };
    let got = await both(1500);
    for (const ms of [5000, 12_000])
      if (got.first.length === 0 || got.second.length === 0)
        got = await both(ms);
    const { heard, first, second } = got;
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
