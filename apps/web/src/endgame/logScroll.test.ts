// The log and what follows it as one long page (ENDGAME.md 5.10): where Finished
// board stands at rest, and how far a finger or a wheel has moved, in pixels, against the row it is on.
import { describe, expect, it } from "vitest";
import {
  heldBy,
  logPage,
  restLine,
  restOf,
  rowAt,
  scrollOf,
} from "./logScroll";

describe("where Finished board stands at rest", () => {
  const desk = { height: 820, foot: 76, head: 0, pitch: 52, line: 395 };
  const phone = { height: 465, foot: 68, head: 49, pitch: 48, line: 232 };

  it("is one row down from the top, with a one-line row before it whole", () => {
    expect(restLine({ ...desk, before: 52 })).toBe(52 + 26);
    expect(restLine({ ...phone, before: 48 })).toBe(49 + 48 + 24);
  });

  it("shows more of a taller row before it where there is room, and never less than a row", () => {
    expect(restLine({ ...desk, before: 140 })).toBe(140 + 26);
    const at = restLine({ ...phone, before: 140 });
    expect(at).toBeGreaterThan(49 + 48 + 24);
    expect(at).toBeLessThan(49 + 140 + 24);
    expect(restLine({ ...phone, height: 210, before: 140 })).toBe(121);
  });

  it("is never under the line the log is read on", () => {
    expect(restLine({ ...phone, line: 100, before: 48 })).toBe(100);
  });
});

const page = logPage({
  height: 465,
  foot: 68,
  line: 232,
  centres: [24, 72, 164.5, 244],
  rest: 121,
  bottom: 480,
});
const bare = logPage({
  height: 465,
  foot: 68,
  line: 232,
  centres: [24, 72],
  rest: null,
  bottom: 0,
});

describe("the page as one length", () => {
  it("has a whole pixel of scroll for each row, with the first on the line at the top", () => {
    expect(page.pad).toBe(232 - 24);
    expect(page.stops).toEqual([0, 48, 141, 220]);
    expect(page.last).toBe(220);
  });

  it("goes on past the last row until what follows is clear of the bar", () => {
    expect(page.home).toBe(220 + 232 - 121);
    // The foot of what follows, 480 under Finished board, stands 10 over the bar.
    expect(232 + 480 - (page.end - page.last)).toBe(465 - 68 - 10);
  });

  it("ends where Finished board rests when all that follows is in sight, or nothing does", () => {
    const short = logPage({
      height: 465,
      foot: 68,
      line: 232,
      centres: [24, 72],
      rest: 121,
      bottom: 90,
    });
    expect(short.end).toBe(short.home);
    expect([bare.last, bare.home, bare.end]).toEqual([48, 48, 48]);
  });

  it("reads a scroll as a row and a row as a scroll, with no step anywhere and none at the join", () => {
    let before = -1e-9;
    for (let s = 0; s <= page.end; s += 1) {
      const y = rowAt(page, s);
      expect(y).toBeGreaterThanOrEqual(before);
      expect(y - before).toBeLessThan(0.03);
      if (s <= page.last) expect(scrollOf(page, y)).toBeCloseTo(s, 6);
      else expect(y).toBe(3);
      before = y;
    }
    expect(rowAt(page, -40)).toBe(0);
  });

  it("rises over the last row alone when the player brings the page there", () => {
    expect(scrollOf(page, 2, 1)).toBe(141);
    expect(scrollOf(page, 3, 1)).toBe(page.home);
    expect(scrollOf(page, 3, 0)).toBe(page.last);
  });

  it("holds with one row, and with none", () => {
    const with_ = (centres: number[]) =>
      logPage({
        height: 400,
        foot: 68,
        line: 200,
        centres,
        rest: 121,
        bottom: 90,
      });
    expect(rowAt(with_([24]), 30)).toBe(0);
    expect(scrollOf(with_([24]), 0, 1)).toBe(79);
    expect(scrollOf(with_([]), 0)).toBe(0);
    expect(rowAt(with_([]), 40)).toBe(0);
  });
});

describe("where a page let go may rest", () => {
  it("is on the nearest row in the log", () => {
    expect(restOf(page, -20)).toBe(0);
    expect(restOf(page, 20)).toBe(0);
    expect(restOf(page, 30)).toBe(48);
    expect(restOf(page, 120)).toBe(141);
  });

  it("is at home on Finished board, and after that wherever it was", () => {
    for (const s of [190, 220, 260, page.home])
      expect(restOf(page, s)).toBe(page.home);
    expect(restOf(page, page.home + 31)).toBe(page.home + 31);
    expect(restOf(page, 5000)).toBe(page.end);
  });
});

describe("a row that was pressed", () => {
  const room = { clear: 60, floor: 380 };
  it("stays where it was as somebody else's line closes over it", () => {
    expect(heldBy({ ...room, was: 240, head: 200, foot: 290 })).toBe(-40);
  });
  it("comes up by as much of its own line as is under the bar, and no higher than the titles", () => {
    expect(heldBy({ ...room, was: 330, head: 330, foot: 420 })).toBe(40);
    expect(heldBy({ ...room, was: 90, head: 90, foot: 900 })).toBe(30);
    expect(heldBy({ ...room, was: 40, head: 40, foot: 900 })).toBe(0);
  });
});
