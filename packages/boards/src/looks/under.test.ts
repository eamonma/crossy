import { describe, expect, it } from "vitest";
import type { LookPattern } from "@crossy/protocol/boards";
import { partAt } from "./under";

const GRID = { cols: 3, rows: 1, blocks: new Set([0, 1]) };
const PATTERN: LookPattern = {
  parts: [
    { id: "bars", every: [{ shape: "line", color: 1, n: [2, 6, 0, 6, 12] }] },
    {
      id: "ring",
      every: [{ shape: "ring", color: 2, n: [6, 6, 4, 1] }],
    },
    {
      id: "ivy",
      every: [{ shape: "dot", color: 3, n: [1, 1, 1], later: true }],
    },
  ],
};
const at = (x: number, y: number, state = 0) =>
  partAt(PATTERN, GRID, [x / 12, y / 12], state);

describe("the part under a point", () => {
  it("is the topmost that has ink there", () => {
    expect(at(6, 2)).toBe("ring");
    expect(at(6, 0.5)).toBe("bars");
    // Through the middle of the ring the bar is seen, and it goes on to the next square.
    expect(at(6, 6)).toBe("bars");
    expect(at(18, 6)).toBe("bars");
  });
  it("is none where only the background is, and none outside the squares it lies on", () => {
    expect(at(11, 11)).toBeNull();
    expect(at(30, 6)).toBeNull();
  });
  it("is there once it has come, and not before", () => {
    expect(at(1, 1)).toBeNull();
    expect(at(1, 1, 1)).toBe("ivy");
  });
});
