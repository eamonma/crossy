import { describe, expect, it } from "vitest";
import { sayWhichNight } from "./nights";

/** Wednesday, 30 December 2026, at nine in the morning where the reader is. */
const NOW = new Date(2026, 11, 30, 9);
const say = (
  [month, day, hour = 21, minute = 0]: readonly [
    number,
    number,
    number?,
    number?,
  ],
  now = NOW,
  year = 2026,
) =>
  sayWhichNight(
    new Date(year, month - 1, day, hour, minute).toISOString(),
    now,
  );

describe("the night a puzzle was solved", () => {
  it("is last night until four in the morning, and yesterday before the evening", () => {
    expect(say([12, 29])).toBe("Last night");
    expect(say([12, 30, 0, 40])).toBe("Last night");
    expect(say([12, 29, 14])).toBe("Yesterday");
    expect(say([12, 30, 7])).toBe("Today");
  });

  it("is still tonight after midnight", () => {
    expect(say([12, 29, 22], new Date(2026, 11, 30, 1))).toBe("Tonight");
    expect(say([12, 29, 22], new Date(2026, 11, 29, 23))).toBe("Tonight");
  });

  it("is a weekday for a week, and then the day, with the month once that is over", () => {
    expect(say([12, 27])).toBe("Sunday");
    expect(say([12, 24])).toBe("Thursday");
    expect(say([12, 23])).toBe("Wed 23");
    expect(say([12, 1])).toBe("Tue 1");
    expect(say([10, 22])).toMatch(/^(22 October|October 22)$/);
  });

  it("has its year once it is another year", () => {
    const january = new Date(2027, 0, 20, 9);
    expect(say([12, 22], january)).toMatch(/22.*2026|2026.*22/);
    // Inside a week the year does not matter.
    expect(say([12, 31], new Date(2027, 0, 2, 9))).toBe("Thursday");
  });

  it("is today for a clock that is a little behind the server's", () => {
    expect(say([12, 30, 9, 5])).toBe("Today");
  });
});
