import { describe, expect, it } from "vitest";
import { allowanceOf } from "./allowance";

describe("what an account may have (PROTOCOL.md section 12e, How many puzzles)", () => {
  it("five puzzles and ten asks in 24 hours, whatever else is on for it", () => {
    for (const features of [[], ["studio", "slop", "slopmaking"]] as const)
      expect(allowanceOf({ features })).toEqual({ puzzles: 5, asks: 10 });
  });

  it("no daily limit with slopunlimited", () => {
    expect(allowanceOf({ features: ["slop", "slopunlimited"] })).toBeNull();
  });
});
