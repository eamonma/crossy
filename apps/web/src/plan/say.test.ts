// When a count resets, by the person's own clock. The time zone is the test's machine's, so the times are
// made in it.
import { describe, expect, it } from "vitest";
import type { LimitUsage } from "@crossy/protocol";
import { sayEvery, sayHas, sayLeft, sayReset, sentences } from "./say";

const now = new Date(2027, 0, 15, 21, 0);
const at = (...when: [number, number, number, number, number?]): string =>
  new Date(2027, ...when).toISOString();
const clock = (hour: number, minute: number): string =>
  new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  })
    .format(new Date(2027, 0, 1, hour, minute))
    .replace(/\s/g, "\u00a0");

describe("when a count resets", () => {
  it("has no words while nothing has been used", () => {
    expect(sayReset(null, now)).toBeNull();
  });

  it("today and tomorrow by the time, and a day after them by its date", () => {
    expect(sayReset(at(0, 15, 23, 10), now)).toBe(`Resets at ${clock(23, 10)}`);
    expect(sayReset(at(0, 16, 10, 10), now)).toBe(
      `Resets tomorrow at ${clock(10, 10)}`,
    );
    expect(sayReset(at(1, 12, 10, 10), now)).toBe("Resets February 12");
  });

  it("the minute it names is one at which the count is back", () => {
    expect(sayReset(at(0, 15, 22, 9, 1), now)).toBe(
      `Resets at ${clock(22, 10)}`,
    );
    // Half a minute before midnight is midnight, and that is tomorrow.
    expect(sayReset(at(0, 15, 23, 59, 30), now)).toBe(
      `Resets tomorrow at ${clock(0, 0)}`,
    );
  });
});

describe("what a plan has", () => {
  it("a day, a month, or so many hours", () => {
    expect(sayEvery({ count: 5, hours: 24 })).toBe("5 a day");
    expect(sayEvery({ count: 2, hours: 720 })).toBe("2 a month");
    expect(sayEvery({ count: 3, hours: 5 })).toBe("3 every 5 hours");
    const slop = { name: "slopPuzzles", hours: 24 } as LimitUsage;
    expect(sayHas({ ...slop, count: 5 })).toBe("5 Slop puzzles a day");
    expect(sayHas({ ...slop, count: 1 })).toBe("1 Slop puzzle a day");
  });

  it("and what is left of it", () => {
    expect([3, 1, 0].map(sayLeft)).toEqual(["3 left", "1 left", "None left"]);
    expect(sentences("2 Slop puzzles left", null)).toBe("2 Slop puzzles left.");
    expect(sentences("None", "Resets at 10:10 a.m.")).toBe(
      "None. Resets at 10:10 a.m.",
    );
  });
});
