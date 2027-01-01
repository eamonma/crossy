import { describe, expect, it } from "vitest";
import { Director } from "./director";
import type { Moment } from "./moments";

const FINISH: Moment = { k: "finish", notes: [] };
const key: Moment = {
  k: "key",
  i: 0,
  x: 0,
  erase: false,
  over: false,
  words: 0,
  first: false,
};

describe("Director", () => {
  it("is the same night every time: one seeded random source, as the prototype's director", () => {
    const a = new Director();
    const b = new Director();
    const run = (d: Director) =>
      [0, 0.1, 0.2, 0.3].flatMap((at) => d.cues(key, at));
    expect(run(a)).toEqual(run(b));
    expect(
      new Set(run(new Director()).map((p) => p.name)).size,
    ).toBeGreaterThan(1);
  });

  it("governs density per kind: a burst of letters in one instant makes one tile", () => {
    const d = new Director();
    const plays = Array.from({ length: 30 }, () => d.cues(key, 5)).flat();
    expect(plays).toHaveLength(1);
  });

  it("a letter's gate does not hold back the rare moments", () => {
    const d = new Director();
    d.cues(key, 5);
    expect(d.cues({ k: "votePass" }, 5).length).toBeGreaterThan(0);
    expect(d.cues(FINISH, 5).length).toBeGreaterThan(0);
  });

  it("nothing sounds over the finish until it has rung out, somebody coming in included", () => {
    const d = new Director();
    const arrive: Moment = { k: "arrive", order: 1, blink: true };
    expect(d.cues(FINISH, 5)).toHaveLength(1);
    for (const at of [5.1, 6.66, 10.1]) {
      expect(d.cues(arrive, at)).toEqual([]);
      expect(d.cues(key, at)).toEqual([]);
    }
    expect(d.cues(arrive, 10.3).length).toBeGreaterThan(0);
  });
});
