// Where a reaction stands in the clue view, which has no board: on its square in a clue on screen,
// else in the rail beside the clock. A sticker never covers a clue's text or number. Pure.
import { describe, expect, it } from "vitest";
import type { Clue } from "../../domain/types";
import { railSlots, stickerHome } from "./stickerHomes";

const clue = (
  number: number,
  direction: Clue["direction"],
  cells: number[],
): Clue => ({ number, direction, cells, text: "x" });

// Cell 12 is where 10 Across and 3 Down cross.
const A10 = clue(10, "across", [11, 12, 13]);
const D3 = clue(3, "down", [2, 12, 22]);
const A20 = clue(20, "across", [21, 22, 23]);

describe("stickerHome", () => {
  it("lands on its square in a clue on screen", () => {
    expect(stickerHome({ cell: 13, userId: "ada" }, [A10, A20], [])).toBe(
      "10A",
    );
  });

  it("goes to the rail when no clue on screen holds its square", () => {
    expect(stickerHome({ cell: 2, userId: "ada" }, [A10, A20], [])).toBeNull();
    expect(stickerHome({ cell: 13, userId: "ada" }, [], [])).toBeNull();
  });

  it("two clues on screen through one square: the sender's own word holds it", () => {
    const words = [{ userId: "ada", cells: [2, 12, 22] }];
    expect(stickerHome({ cell: 12, userId: "ada" }, [A10, D3], words)).toBe(
      "3D",
    );
  });

  it("two clues on screen through one square and the sender on neither: the first on screen holds it, never both", () => {
    const words = [{ userId: "ada", cells: [21, 22, 23] }];
    expect(stickerHome({ cell: 12, userId: "ada" }, [A10, D3], words)).toBe(
      "10A",
    );
    expect(stickerHome({ cell: 12, userId: "bo" }, [D3, A10], words)).toBe(
      "3D",
    );
  });
});

describe("railSlots", () => {
  it("the first sticker takes the slot nearest the clock, the next the one beside it", () => {
    const slots = railSlots(new Map(), ["a", "b"]);
    expect(slots.get("a")).toBe(0);
    expect(slots.get("b")).toBe(1);
  });

  it("a sticker keeps its slot as others come and go: nothing standing ever moves", () => {
    let slots = railSlots(new Map(), ["a", "b", "c"]);
    slots = railSlots(slots, ["b", "c"]);
    expect(slots.get("b")).toBe(1);
    expect(slots.get("c")).toBe(2);
    expect(slots.has("a")).toBe(false);
    // A newcomer fills the gap the first left, not the far end.
    slots = railSlots(slots, ["b", "c", "d"]);
    expect(slots.get("d")).toBe(0);
    expect(slots.get("b")).toBe(1);
  });
});
