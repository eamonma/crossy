// Story's pager: "‹ 6 Down ›" moves to the real next word, in the order the clue list reads (the
// Across numbers, then the Down numbers), round the ends.
import { describe, expect, it } from "vitest";
import type { GridWord } from "./logRows";
import { pagerOrder, pageFrom } from "./pager";

const w = (number: number, direction: "across" | "down"): GridWord => ({
  number,
  direction,
  cells: [number],
});
// Given out of order, as the log meets them.
const words = [w(7, "down"), w(1, "across"), w(6, "down"), w(4, "across")];

describe("pager", () => {
  it("reads Across by number, then Down by number", () => {
    expect(pagerOrder(words).map((x) => `${x.number}${x.direction}`)).toEqual([
      "1across",
      "4across",
      "6down",
      "7down",
    ]);
  });

  it("pages to the next and previous word", () => {
    const order = pagerOrder(words);
    expect(pageFrom(order, w(6, "down"), 1)).toMatchObject({
      number: 7,
      direction: "down",
    });
    expect(pageFrom(order, w(6, "down"), -1)).toMatchObject({
      number: 4,
      direction: "across",
    });
  });

  it("goes round the ends", () => {
    const order = pagerOrder(words);
    expect(pageFrom(order, w(7, "down"), 1)).toMatchObject({
      number: 1,
      direction: "across",
    });
    expect(pageFrom(order, w(1, "across"), -1)).toMatchObject({
      number: 7,
      direction: "down",
    });
  });
});
