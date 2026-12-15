import { describe, expect, it } from "vitest";
import { pencilCells, pencilOffered } from "./pencil";

describe("pencil is offered only where someone can type (D33)", () => {
  it("an ongoing room offers it to a solver or host", () => {
    expect(pencilOffered({ status: "ongoing", spectator: false })).toBe(true);
  });

  it("a spectator and a finished room offer no pencil", () => {
    expect(pencilOffered({ status: "ongoing", spectator: true })).toBe(false);
    expect(pencilOffered({ status: "completed", spectator: false })).toBe(
      false,
    );
    expect(pencilOffered({ status: "abandoned", spectator: false })).toBe(
      false,
    );
  });
});

describe("the squares drawn in graphite (D33)", () => {
  const store = { renderPencil: (cell: number) => cell === 1 || cell === 3 };

  it("reads every square's composite pencil state", () => {
    expect([...pencilCells(store, 5, "ongoing")]).toEqual([1, 3]);
  });

  it("a solved board renders every letter as ink", () => {
    expect(pencilCells(store, 5, "completed").size).toBe(0);
  });

  it("an ended board keeps its guesses as they stood", () => {
    expect([...pencilCells(store, 5, "abandoned")]).toEqual([1, 3]);
  });
});
