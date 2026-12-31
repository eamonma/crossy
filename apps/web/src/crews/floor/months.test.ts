// The month each puzzle of a crew belongs to: the one it was solved in, where the reader is. The iPhone's own
// (FloorMonthsTests.swift).
import { describe, expect, it } from "vitest";
import { Months, monthsIn } from "./months";

const york = new Months({ locale: "en-GB", timeZone: "America/New_York" });
const tokyo = new Months({ locale: "en-GB", timeZone: "Asia/Tokyo" });

describe("the month of a puzzle", () => {
  it("a puzzle is of the month it was where the reader is", () => {
    const evening = "2026-10-31T20:30:00.000Z";
    const october = "2026-10-04T12:00:00.000Z";
    expect(york.of(october)).not.toBeNull();
    expect(york.of(evening)).toBe(york.of(october));
    expect(tokyo.of(evening)).not.toBe(tokyo.of(october));
    expect(york.of("soon")).toBeNull();
  });

  it("a month has its year once that is over", () => {
    const now = new Date("2026-12-30T12:00:00.000Z");
    const [this_, last] = [
      york.of("2026-10-04T12:00:00.000Z")!,
      york.of("2025-10-04T12:00:00.000Z")!,
    ];
    expect(last).toBeLessThan(this_);
    expect(york.name(this_, now)).toBe("October");
    expect(york.name(last, now)).toBe("October 2025");
  });

  it("a calendar with other months has its own", () => {
    const hebrew = new Months({
      locale: "en-GB",
      timeZone: "Asia/Jerusalem",
      calendar: "hebrew",
    });
    // Rosh Hashanah of 5787 began on the evening of 11 September 2026.
    expect(hebrew.of("2026-09-10T12:00:00.000Z")).not.toBe(
      hebrew.of("2026-09-14T12:00:00.000Z"),
    );
  });

  it("whichever of a month's puzzles comes first, a later month is larger", () => {
    for (const zone of ["Pacific/Auckland", "America/St_Johns", "Asia/Gaza"]) {
      const there = new Months({ locale: "en-GB", timeZone: zone });
      const ends = there.of("2026-03-31T22:00:00.000Z")!;
      const starts = there.of("2026-03-02T01:00:00.000Z")!;
      const next = there.of("2026-04-02T01:00:00.000Z")!;
      expect(starts).toBeLessThan(next);
      expect(ends).toBeLessThanOrEqual(next);
    }
  });

  it("one after another, for whoever has no hand on them", () => {
    expect(monthsIn([30, null, 10, 20, 20])).toEqual([10, 20, 30]);
    expect(monthsIn([null])).toEqual([]);
  });
});
