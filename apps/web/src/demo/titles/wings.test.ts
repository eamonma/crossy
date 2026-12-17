// Place cards' wings (`?demo=titles`): each card beside the board, as near the height of its
// squares as the cards around it allow. Written before wings.ts.
import { describe, expect, it } from "vitest";
import { sideOf, stack } from "./wings";

describe("stack: cards beside the board, near their squares, never on top of each other", () => {
  it("puts a lone card centred on its anchor", () => {
    expect(stack([{ anchor: 20, height: 8 }], 0, 50, 1)).toEqual([16]);
  });

  it("pushes cards apart in anchor order, keeping the gap", () => {
    const tops = stack(
      [
        { anchor: 21, height: 8 },
        { anchor: 20, height: 8 },
      ],
      0,
      50,
      1,
    );
    // The second (anchor 20) stays above the first (anchor 21).
    expect(tops[1]).toBeLessThan(tops[0] as number);
    expect((tops[0] as number) - (tops[1] as number)).toBeGreaterThanOrEqual(9);
  });

  it("keeps every card inside the wing, pulling up from the bottom when it must", () => {
    const items = [
      { anchor: 46, height: 10 },
      { anchor: 48, height: 10 },
      { anchor: 49, height: 10 },
    ];
    const tops = stack(items, 5, 50, 1);
    tops.forEach((t, i) => {
      expect(t).toBeGreaterThanOrEqual(5);
      expect(t + (items[i] as { height: number }).height).toBeLessThanOrEqual(
        50 + 1e-9,
      );
    });
    const sorted = [...tops].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++)
      expect(
        (sorted[i] as number) - (sorted[i - 1] as number),
      ).toBeGreaterThanOrEqual(11 - 1e-9);
  });
});

describe("sideOf: a card stands on the side of the board its squares are on", () => {
  it("sends the left half left and the right half right, balancing a crowded side", () => {
    expect(sideOf([0.2, 0.8, 0.3], 4)).toEqual(["left", "right", "left"]);
    // Five cards all on the left, four to a wing: the one nearest the middle crosses over.
    expect(sideOf([0.1, 0.2, 0.3, 0.45, 0.15], 4)).toEqual([
      "left",
      "left",
      "left",
      "right",
      "left",
    ]);
  });
});
