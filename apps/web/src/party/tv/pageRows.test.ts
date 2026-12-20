// The TV page's rows of goes (WordPage.tsx) scroll by whole rows: the window over them never cuts
// a row at its top or bottom edge, and the row on the playhead is always in it.
import { describe, expect, it } from "vitest";
import { rowWindow } from "./pageRows";
import type { RowBox } from "./pageRows";

/** Rows of `heights`, `gap` apart, from the list's top. */
function rows(heights: readonly number[], gap = 10): RowBox[] {
  let top = 0;
  return heights.map((height) => {
    const r = { top, height };
    top += height + gap;
    return r;
  });
}

function whole(list: readonly RowBox[], box: number, target: number) {
  const w = rowWindow(list, box, target);
  for (let i = 0; i < list.length; i++) {
    const r = list[i]!;
    const top = r.top - w.y;
    const bottom = top + r.height;
    const shown = i >= w.first && i <= w.last;
    if (shown) {
      expect(top, `row ${i} top`).toBeGreaterThanOrEqual(-1e-9);
      expect(bottom, `row ${i} bottom`).toBeLessThanOrEqual(box + 1e-9);
    }
  }
  expect(target).toBeGreaterThanOrEqual(w.first);
  expect(target).toBeLessThanOrEqual(w.last);
  return w;
}

describe("the rows' window", () => {
  it("a list that fits never moves and shows every row", () => {
    const list = rows([40, 40, 40]);
    expect(rowWindow(list, 200, 2)).toEqual({ y: 0, first: 0, last: 2 });
  });

  it("whole rows only, wherever the playhead is, for rows of mixed heights", () => {
    const list = rows([40, 64, 40, 40, 64, 40, 40, 40, 64, 40, 40, 40]);
    for (const box of [130, 157, 200, 251])
      for (let t = 0; t < list.length; t++) whole(list, box, t);
  });

  it("the window's top is a row's top, so the first row shown is never cut", () => {
    const list = rows(Array.from({ length: 32 }, (_, i) => (i % 3 ? 40 : 64)));
    for (let t = 0; t < list.length; t++) {
      const w = whole(list, 300, t);
      expect(w.y).toBe(list[w.first]!.top);
    }
  });

  it("the playhead's row sits near the line it is kept on, early in the window", () => {
    const list = rows(Array.from({ length: 20 }, () => 40));
    const w = rowWindow(list, 300, 10, 0.4);
    const mid = list[10]!.top + 20 - w.y;
    expect(mid).toBeGreaterThan(300 * 0.2);
    expect(mid).toBeLessThan(300 * 0.6);
  });

  it("at the end the window stands on the last row", () => {
    const list = rows(Array.from({ length: 20 }, () => 40));
    const w = whole(list, 300, 19);
    expect(w.last).toBe(19);
  });

  it("a row taller than the window is shown from its top", () => {
    const list = rows([40, 400, 40]);
    const w = rowWindow(list, 300, 1);
    expect(w.first).toBe(1);
    expect(w.y).toBe(list[1]!.top);
  });
});
