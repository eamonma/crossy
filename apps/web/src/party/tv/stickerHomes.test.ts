// Where a reaction stands in the clue view, which has no board: on its square in a clue on screen,
// else in the rail beside the clock. A sticker never covers a clue's text or number. Pure.
import { describe, expect, it } from "vitest";
import type { Clue } from "../../domain/types";
import { nextHome, railSlots, stickerHome } from "./stickerHomes";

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

describe("nextHome", () => {
  const ada = { cell: 13, userId: "ada", pulse: 0 };

  it("a sticker keeps its home while that clue stays on screen, wherever the sender goes", () => {
    const was = nextHome(undefined, ada, [A10, A20], []);
    expect(was.clue).toBe("10A");
    const words = [{ userId: "ada", cells: [21, 22, 23] }];
    expect(nextHome(was, ada, [A20, A10], words)).toBe(was);
  });

  it("when its clue leaves the screen (a page turns, the clue fills) it finds a new home by the same rule", () => {
    const D13 = clue(13, "down", [3, 13, 23]);
    const was = nextHome(undefined, ada, [A10], []);
    expect(nextHome(was, ada, [D13], []).clue).toBe("13D");
    expect(nextHome(was, ada, [A20], []).clue).toBeNull();
  });

  it("one in the rail stays in its slot as pages turn", () => {
    const was = nextHome(undefined, ada, [A20], []);
    expect(was.clue).toBeNull();
    expect(nextHome(was, ada, [A10], [])).toBe(was);
  });

  it("a re-sent or moved sticker is placed afresh", () => {
    const was = nextHome(undefined, ada, [A20], []);
    expect(nextHome(was, { ...ada, pulse: 1 }, [A10], []).clue).toBe("10A");
    expect(nextHome(was, { ...ada, cell: 22 }, [A20], []).clue).toBe("20A");
  });
});

describe("nextHome while a call stands (the clues stepped back)", () => {
  const ada = { cell: 13, userId: "ada", pulse: 0 };

  it("a sticker already on a square stays there, stepping back with its clue, even as the page turns", () => {
    const was = nextHome(undefined, ada, [A10], []);
    expect(nextHome(was, ada, [A10], [], true)).toBe(was);
    expect(nextHome(was, ada, [A20], [], true)).toBe(was);
  });

  it("one that arrives during the call stands in the rail, never on a faded square", () => {
    expect(nextHome(undefined, ada, [A10], [], true).clue).toBeNull();
    const was = nextHome(undefined, ada, [A10], []);
    expect(
      nextHome(was, { ...ada, pulse: 1 }, [A10], [], true).clue,
    ).toBeNull();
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
