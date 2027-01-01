// That the format has room for what a maker draws, and not only for the looks.
import { describe, expect, it } from "vitest";
import { FIFTEEN } from "./grids.test-util";
import { cutStrip, momentAt, overLimits, readStrip, timed } from "./index";
import { HOLE, MAKERS } from "./makers.test-util";

describe("what a maker draws", () => {
  const strip = timed(MAKERS);
  it("is within the limits, and is read as it was sent", () => {
    expect(overLimits(strip)).toEqual([]);
    const { ending } = cutStrip(strip);
    expect(readStrip(JSON.parse(JSON.stringify(ending)))).toEqual(ending);
  });
  it("INV-6: of all of it, the first board has the pattern alone", () => {
    const { art } = cutStrip(strip);
    expect(art).toHaveLength(1);
    expect(JSON.stringify(art)).not.toMatch(/glow|ffd7a8|0c0a10/);
  });
  it("sinks its letters as the hole opens under each", () => {
    const { ms: first = 0 } = strip.boards[1]!;
    const { ms = 0 } = strip.boards[2]!;
    const { gone } = momentAt(strip, FIFTEEN, first + ms * 0.6);
    expect(gone).toEqual([[HOLE[0], expect.closeTo(1, 2)]]);
  });
});
