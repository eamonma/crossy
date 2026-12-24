// Each limit of PROTOCOL.md section 12e, "How many puzzles", at one under, at, and one over, and at the edge
// of its window. What the facts are read from is spending.test.ts.
import { describe, expect, it } from "vitest";
import { SLOP_LIMITS } from "@crossy/protocol";
import type { Allowance } from "./allowance";
import { standingFrom } from "./limits";
import type { Facts } from "./limits";

const NOW = new Date("2026-12-23T20:00:00.000Z");
const { dayMs: DAY, puzzleUsd, dayUsd, monthUsd } = SLOP_LIMITS;
const HOUR = 60 * 60_000;
/** What it is, is allowance.test.ts's. How the window goes is vectors/plans/count.json. */
const MAY_HAVE: Allowance = {
  puzzles: { count: 5, hours: 24 },
  since: null,
  asks: 10,
};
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
  { open = true, allowance = MAY_HAVE as Allowance | null, now = NOW } = {},
) => standingFrom({ ...NOTHING, ...facts }, { open, allowance, now });
const CAN = { why: null, nextAt: null };

describe("the plan's puzzles", () => {
  it("four leave one, five leave none until the count resets, a window after the first", () => {
    expect(standing({})).toEqual({ ...CAN, left: 5 });
    expect(standing({ asks: puzzles(4) })).toEqual({ ...CAN, left: 1 });
    expect(standing({ asks: puzzles(5) })).toEqual({
      why: "dayFull",
      nextAt: new Date(ago(5 * HOUR).getTime() + DAY),
      left: 0,
    });
    // One over, from a time when it was not counted: the reset is still a window after the first.
    expect(standing({ asks: puzzles(6) })).toEqual({
      why: "dayFull",
      nextAt: new Date(ago(6 * HOUR).getTime() + DAY),
      left: 0,
    });
  });

  it("the time it gives is one that is taken, and all of them are back at once", () => {
    const asks = [
      ...[1, 2, 3, 4].map((ms) => ({ at: ago(ms), counts: true })),
      { at: ago(DAY - 1), counts: true },
    ];
    const { why, nextAt } = standing({ asks });
    expect([why, nextAt]).toEqual(["dayFull", new Date(NOW.getTime() + 1)]);
    expect(standing({ asks }, { now: nextAt! })).toEqual({ ...CAN, left: 5 });
  });

  it("a longer window holds a puzzle that the day of ten asks has forgotten", () => {
    const allowance = {
      ...MAY_HAVE,
      puzzles: { count: 2, hours: 30 * 24 },
    };
    const asks = [20 * DAY, 3 * DAY].map((ms) => ({
      at: ago(ms),
      counts: true,
    }));
    expect(standing({ asks }, { allowance })).toEqual({
      why: "dayFull",
      nextAt: new Date(NOW.getTime() + 10 * DAY),
      left: 0,
    });
    // A plan that began after the first has used one, and that one opened its window.
    expect(
      standing({ asks }, { allowance: { ...allowance, since: ago(5 * DAY) } }),
    ).toEqual({ ...CAN, left: 1 });
  });
});

describe("ten asks of any kind a person in 24 hours", () => {
  it("failures take no puzzle, nine leave one, and ten leave none", () => {
    expect(standing({ asks: failures(5) })).toEqual({ ...CAN, left: 5 });
    expect(standing({ asks: failures(9) })).toEqual({ ...CAN, left: 1 });
    for (const n of [10, 11])
      expect(standing({ asks: failures(n) })).toEqual({
        why: "dayFull",
        nextAt: new Date(ago(10 * HOUR).getTime() + DAY),
        left: 0,
      });
  });

  it("with both full the later of the two times is the one that is true", () => {
    // The first puzzle is ten hours old, and the tenth ask back is ten hours old.
    const asks = [...failures(5), ...puzzles(10).slice(5)];
    expect(standing({ asks }).nextAt).toEqual(
      new Date(ago(10 * HOUR).getTime() + DAY),
    );
    // The first puzzle is five hours old, so its reset is the later.
    const mostly = [...puzzles(5), ...failures(10).slice(5)];
    expect(standing({ asks: mostly }).nextAt).toEqual(
      new Date(ago(5 * HOUR).getTime() + DAY),
    );
    // The first puzzle is twenty hours old: the count resets first, and the ten asks still hold.
    const early = [
      { at: ago(20 * HOUR), counts: true },
      ...puzzles(4),
      ...failures(10).slice(4),
    ];
    expect(standing({ asks: early }).nextAt).toEqual(
      new Date(ago(10 * HOUR).getTime() + DAY),
    );
  });

  it("an account that is not counted has neither, and everybody's money all the same", () => {
    const free = { allowance: null };
    expect(standing({ asks: puzzles(20) }, free)).toEqual({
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
    const all = { asks: puzzles(5), line: 10, day: dayUsd };
    const nextAt = new Date(ago(5 * HOUR).getTime() + DAY);
    expect(standing(all)).toEqual({ why: "closed", nextAt, left: 0 });
    expect(standing({ ...all, day: 0 }).why).toBe("dayFull");
    expect(standing({ asks: puzzles(5) }, { open: false }).why).toBe("closed");
    expect(standing({}, { open: false })).toEqual({
      why: "closed",
      nextAt: null,
      left: 5,
    });
  });
});
