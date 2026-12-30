// What this browser keeps of air hockey for each person who signs in on it: the iPhone's own (CrewHockeyTests.swift).
import { beforeEach, describe, expect, it } from "vitest";
import { HockeyKeeps, MOST_RESULTS } from "./keeps";
import { Match } from "./match";

let kept: Map<string, string>;
let now = 1_000_000;
const store = () => ({
  getItem: (key: string) => kept.get(key) ?? null,
  setItem: (key: string, value: string) => void kept.set(key, value),
  removeItem: (key: string) => void kept.delete(key),
});
const keeps = (you = "ada") => new HockeyKeeps(you, store(), () => now);
const match = () => ({
  kind: "sprinter",
  match: new Match("attacker", 3).keep(),
});
const DAY = 86_400_000;

beforeEach(() => {
  kept = new Map();
  now = 1_000_000;
});

describe("what is kept", () => {
  it("has nothing in the crew's settings until the mallets are found", () => {
    const one = keeps();
    expect(one.rows).toEqual([]);
    one.find();
    expect(one.rows).toEqual(["play", "turnOff"]);
    expect(keeps().hasFound).toBe(true);
  });

  it("has one row to turn it on again once it is off, and what was found stays found", () => {
    const one = keeps();
    one.find();
    one.turn(false);
    expect(one.rows).toEqual(["turnOn"]);
    expect(keeps().isOn).toBe(false);
    one.turn(true);
    expect(keeps().rows).toEqual(["play", "turnOff"]);
  });

  it("is one person's and not another's", () => {
    const ada = keeps("ada");
    ada.find();
    ada.turn(false);
    ada.keep(match(), "crew");
    const ben = keeps("ben");
    expect([ben.hasFound, ben.isOn]).toEqual([false, true]);
    expect(ben.stopped("crew")).toBeNull();
    expect(keeps("ada").stopped("crew")).not.toBeNull();
  });

  it("goes on with a match for a day, and at its own table", () => {
    keeps().keep(match(), "crew");
    now += DAY - 1;
    expect(keeps().stopped("crew")?.kind).toBe("sprinter");
    expect(keeps().stopped("another")).toBeNull();
    now += 1;
    expect(keeps().stopped("crew")).toBeNull();
    // Nor from a time that has not come.
    now -= DAY + 5000;
    expect(keeps().stopped("crew")).toBeNull();
  });

  it("has no match in what is not one", () => {
    for (const text of ["not json", "null", "7", '{"at":1000000}']) {
      kept.set("crossy.crew.hockey.match.ada", text);
      expect(keeps().stopped("crew")).toBeNull();
    }
  });

  it("gives back a match as it was", () => {
    keeps().keep(match(), "crew");
    const again = Match.from(keeps().stopped("crew")?.match);
    expect(again?.keep()).toEqual(match().match);
  });

  it("keeps how each ended, the last two hundred", () => {
    for (let k = 0; k < MOST_RESULTS + 5; k += 1) {
      now = k;
      keeps().ended({ mine: 5, theirs: k % 5 }, "closer", "crew");
    }
    const { results } = keeps();
    expect(results).toHaveLength(MOST_RESULTS);
    expect(results.at(-1)).toEqual({
      crewId: "crew",
      kind: "closer",
      score: { mine: 5, theirs: (MOST_RESULTS + 4) % 5 },
      endedAt: MOST_RESULTS + 4,
    });
  });

  it("is gone with the account", () => {
    const one = keeps();
    one.find();
    one.turn(false);
    one.keep(match(), "crew");
    one.ended({ mine: 5, theirs: 1 }, null, "crew");
    keeps("ben").find();
    one.forget();
    expect([...kept.keys()]).toEqual(["crossy.crew.hockey.found.ben"]);
    expect([one.hasFound, one.isOn]).toEqual([false, true]);
  });

  it("is told to whoever shows it", () => {
    const one = keeps();
    let told = 0;
    const stop = one.subscribe(() => (told += 1));
    one.find();
    one.find();
    one.turn(false);
    expect(told).toBe(2);
    stop();
    one.turn(true);
    expect(told).toBe(2);
  });

  it("asks nothing of a browser that cannot remember", () => {
    const none = new HockeyKeeps(
      "ada",
      {
        getItem: () => {
          throw new Error("no");
        },
        setItem: () => {
          throw new Error("no");
        },
        removeItem: () => {
          throw new Error("no");
        },
      },
      () => now,
    );
    none.find();
    none.keep(match(), "crew");
    none.ended({ mine: 5, theirs: 0 }, null, "crew");
    // For as long as the page is open.
    expect(none.rows).toEqual(["play", "turnOff"]);
    expect(none.stopped("crew")).toBeNull();
  });
});
