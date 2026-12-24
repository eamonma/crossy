// Each limit of PROTOCOL.md section 12e, "How many puzzles", at one under, at, and one over, and at the edge
// of its window. What the facts are read from is spending.test.ts.
import { describe, expect, it } from "vitest";
import { SLOP_LIMITS } from "@crossy/protocol";
import { standingFrom } from "./limits";
import type { Facts } from "./limits";

const NOW = new Date("2026-12-23T20:00:00.000Z");
const { dayMs: DAY, puzzleUsd, dayUsd, monthUsd } = SLOP_LIMITS;
const HOUR = 60 * 60_000;
const ago = (ms: number): Date => new Date(NOW.getTime() - ms);
/** This many puzzles, one an hour, the latest an hour ago. */
const puzzles = (n: number): Facts["asks"] =>
  Array.from({ length: n }, (_, i) => ({
    at: ago((i + 1) * HOUR),
    counts: true,
  }));
const failures = (n: number): Facts["asks"] =>
  puzzles(n).map((one) => ({ ...one, counts: false }));
const NOTHING: Facts = { asks: [], line: 0, day: 0, month: 0, held: 0 };
const standing = (
  facts: Partial<Facts>,
  { open = true, counted = true, now = NOW } = {},
) => standingFrom({ ...NOTHING, ...facts }, { open, counted, now });
const CAN = { why: null, nextAt: null };

describe("three puzzles a person in 24 hours", () => {
  it("two leave one, three leave none until the first is 24 hours old", () => {
    expect(standing({})).toEqual({ ...CAN, left: 3 });
    expect(standing({ asks: puzzles(2) })).toEqual({ ...CAN, left: 1 });
    const third = ago(3 * HOUR);
    const full = {
      why: "dayFull",
      nextAt: new Date(third.getTime() + DAY),
      left: 0,
    };
    expect(standing({ asks: puzzles(3) })).toEqual(full);
    // One over, from a time when it was not counted: the third back is still the one to wait for.
    expect(standing({ asks: puzzles(4) })).toEqual(full);
  });

  it("one counts until it is exactly 24 hours old, and the time it gives is one that is taken", () => {
    const asks = [
      { at: ago(1), counts: true },
      { at: ago(2), counts: true },
      { at: ago(DAY - 1), counts: true },
    ];
    const { why, nextAt } = standing({ asks });
    expect([why, nextAt]).toEqual(["dayFull", new Date(NOW.getTime() + 1)]);
    expect(standing({ asks }, { now: nextAt! })).toEqual({ ...CAN, left: 1 });
  });
});

describe("six asks of any kind a person in 24 hours", () => {
  it("failures take no puzzle, five leave one, and six leave none", () => {
    expect(standing({ asks: failures(3) })).toEqual({ ...CAN, left: 3 });
    expect(standing({ asks: failures(5) })).toEqual({ ...CAN, left: 1 });
    for (const n of [6, 7])
      expect(standing({ asks: failures(n) })).toEqual({
        why: "dayFull",
        nextAt: new Date(ago(6 * HOUR).getTime() + DAY),
        left: 0,
      });
  });

  it("with both full the later of the two times is the one that is true", () => {
    const asks = [...failures(3), ...puzzles(6).slice(3)];
    expect(standing({ asks }).nextAt).toEqual(
      new Date(ago(6 * HOUR).getTime() + DAY),
    );
    const mostly = [...puzzles(3), ...failures(6).slice(3)];
    expect(standing({ asks: mostly }).nextAt).toEqual(
      new Date(ago(3 * HOUR).getTime() + DAY),
    );
  });

  it("an account that is not counted has neither, and everybody's money all the same", () => {
    const free = { counted: false };
    expect(standing({ asks: puzzles(9) }, free)).toEqual({
      ...CAN,
      left: null,
    });
    expect(standing({ day: dayUsd }, free).why).toBe("closed");
    expect(standing({ month: monthUsd }, free).why).toBe("closed");
    expect(standing({ held: dayUsd }, free).why).toBe("busy");
  });
});

describe("everybody's money", () => {
  for (const [name, limit] of [
    ["day", dayUsd],
    ["month", monthUsd],
  ] as const) {
    it(`the ${name}'s: room for one more puzzle to the cent, and none a cent over`, () => {
      const most = limit - puzzleUsd;
      for (const [spent, why] of [
        [most - 0.01, null],
        [most, null],
        [most + 0.01, "closed"],
        [limit, "closed"],
        [limit + 1, "closed"],
      ] as const)
        expect(standing({ [name]: spent }).why, String(spent)).toBe(why);
    });

    it(`the ${name}'s: what asks still hold is as good as spent, and is given back`, () => {
      const spent = limit - 3 * puzzleUsd;
      expect(standing({ [name]: spent, held: 2 * puzzleUsd }).why).toBeNull();
      for (const held of [2 * puzzleUsd + 0.01, 3 * puzzleUsd])
        expect(standing({ [name]: spent, held }).why).toBe("busy");
    });
  }

  it("a sum that is no number is a no", () => {
    for (const facts of [{ day: NaN }, { month: NaN }, { held: NaN }])
      expect(standing(facts).why).not.toBeNull();
  });
});

describe("the rest", () => {
  it("nine in the line leave a place, and ten none", () => {
    for (const [line, why] of [
      [9, null],
      [10, "busy"],
      [11, "busy"],
    ] as const)
      expect(standing({ line }).why).toBe(why);
  });

  it("closed is said before a person's own limit, and that before busy", () => {
    const all = { asks: puzzles(3), line: 10, day: dayUsd };
    expect(standing(all)).toEqual({ why: "closed", nextAt: null, left: 0 });
    expect(standing({ ...all, day: 0 }).why).toBe("dayFull");
    expect(standing({ asks: puzzles(3) }, { open: false }).why).toBe("closed");
    expect(standing({}, { open: false })).toEqual({
      why: "closed",
      nextAt: null,
      left: 3,
    });
  });
});
