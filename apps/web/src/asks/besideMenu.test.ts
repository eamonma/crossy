// Where the reader's crews open from the menu of a clue (design/solve/ASKING.md A3): beside it where the
// window has the room, and over it on a phone, whole.
import { describe, expect, it } from "vitest";
import { overMenu } from "./besideMenu";

const right = (row: { left: number; right: number }, wide: number) =>
  row.right + overMenu(row, 288, wide) + 288;

describe("A3 the crews' menu", () => {
  it("A3: stands beside the menu, on whichever side has the room", () => {
    expect(overMenu({ left: 400, right: 680 }, 288, 1440)).toBe(0);
    // No room to the right, and the menu component turns to the left by itself.
    expect(overMenu({ left: 1140, right: 1420 }, 288, 1440)).toBe(0);
  });

  it("A3: on a phone it lies over the menu, inside the window", () => {
    for (const wide of [393, 440])
      for (const left of [13, wide - 300]) {
        const row = { left, right: left + 278 };
        expect(right(row, wide)).toBe(wide - 8);
        expect(right(row, wide) - 288).toBeGreaterThanOrEqual(8);
      }
  });
});
