import { describe, expect, it } from "vitest";
import { listHeight, shareAfter, solve, usualPlace } from "./layout";
import type { Ask, Rect, Shape, Solved } from "./layout";

/** The room under the toolbar in a window of this size: the page's gutter, border and toolbar off. */
const room = (w: number, h: number) => ({ width: w - 34, height: h - 71 });
const WINDOWS = {
  "768 by 1024": room(768, 1024),
  "820 by 1180": room(820, 1180),
  "1180 by 820": room(1180, 820),
  "960 by 1000": room(960, 1000),
  "960 by 540": room(960, 540),
  "1280 by 680": room(1280, 680),
  "1440 by 900": room(1440, 900),
  "1600 by 900": room(1600, 900),
  "1920 by 1080": room(1920, 1080),
  "2560 by 1300": room(2560, 1300),
  "3440 by 1300": room(3440, 1300),
};
type Window = keyof typeof WINDOWS;
const of = (cols: number, rows: number, each: number, letters = 26): Shape => ({
  cols,
  rows,
  across: Array.from({ length: each }, () => letters),
  down: Array.from({ length: each }, () => letters),
});
const SHAPES = {
  "5 by 5": of(5, 5, 5),
  "9 by 9": of(9, 9, 14),
  "15 by 15": of(15, 15, 39),
  "15 by 15, long clues": of(15, 15, 39, 150),
  "15 by 21": of(15, 21, 55),
  "21 by 21": of(21, 21, 70),
  "21 by 21, long clues": of(21, 21, 70, 150),
};
const FIFTEEN = SHAPES["15 by 15"];
const ask = (at: Window, shape = FIFTEEN, more: Partial<Ask> = {}): Ask => ({
  ...WINDOWS[at],
  em: 16,
  shape,
  place: null,
  board: null,
  ...more,
});
const panels = (s: Solved): Rect[] => [
  s.board,
  s.tray,
  s.band,
  s.across,
  s.down,
];
const meet = (a: Rect, b: Rect): boolean =>
  a.x + 0.5 < b.x + b.w &&
  b.x + 0.5 < a.x + a.w &&
  a.y + 0.5 < b.y + b.h &&
  b.y + 0.5 < a.y + a.h;
const windows = Object.keys(WINDOWS) as Window[];

function expectWhole(s: Solved, at: { width: number; height: number }): void {
  const all = panels(s);
  for (const r of [...all, s.story, ...(s.spare ? [s.spare] : [])]) {
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.y).toBeGreaterThanOrEqual(0);
    expect(r.x + r.w).toBeLessThanOrEqual(at.width + 0.5);
    expect(r.y + r.h).toBeLessThanOrEqual(at.height + 0.5);
  }
  all.forEach((a, i) =>
    all.slice(i + 1).forEach((b) => expect(meet(a, b)).toBe(false)),
  );
  for (const r of [s.story, ...(s.spare ? [s.spare] : [])])
    for (const other of [s.board, s.band]) expect(meet(r, other)).toBe(false);
}

describe("at every window and puzzle", () => {
  it.each(
    windows.flatMap((w) =>
      Object.entries(SHAPES).map(([p, shape]) => [w, p, shape] as const),
    ),
  )("%s, %s: nothing overlaps or leaves the page", (w, _p, shape) => {
    for (const place of [null, "sides", "right", "left", "under"] as const)
      expectWhole(solve(ask(w, shape, { place })), WINDOWS[w]);
  });
  it("keeps the grid's own shape, and never draws a side past 1000", () => {
    for (const w of windows)
      for (const shape of Object.values(SHAPES)) {
        const { board } = solve(ask(w, shape));
        expect(board.w / board.h).toBeCloseTo(shape.cols / shape.rows, 1);
        expect(Math.max(board.w, board.h)).toBeLessThanOrEqual(1001);
      }
  });
  it("gives the story a column wide enough for its controls", () => {
    for (const w of windows)
      expect(solve(ask(w)).story.w, w).toBeGreaterThanOrEqual(290);
  });
});

describe("the board holds still", () => {
  it("stands where the window and the grid's size put it, whatever the clues", () => {
    for (const w of windows)
      for (const place of [null, "sides", "right", "left", "under"] as const) {
        const at = (each: number, letters: number) => {
          const s = solve(ask(w, of(15, 15, each, letters), { place }));
          return [s.board, s.band, s.tray];
        };
        expect(at(30, 12), `${w} ${place}`).toEqual(at(44, 170));
      }
  });
});

describe("the lists hold still too", () => {
  it("keep the edge beside the board, and one over the other their split, whatever the clues", () => {
    for (const w of windows) {
      const at = (each: number, letters: number) => {
        const { across, down } = solve(ask(w, of(15, 15, each, letters)));
        return [down.x, down.y, across.y];
      };
      expect(at(15, 5), w).toEqual(at(44, 170));
    }
  });
});

describe("the page's own choice", () => {
  const place = (w: Window, shape = FIFTEEN) => usualPlace(ask(w, shape));
  it("is the clues either side of the board wherever that costs the board nothing", () => {
    for (const w of [
      "1280 by 680",
      "1440 by 900",
      "1920 by 1080",
      "2560 by 1300",
      "3440 by 1300",
    ] as const)
      expect(place(w), w).toBe("sides");
  });
  it("is one side when two would make the board smaller", () => {
    expect(place("1180 by 820")).toBe("right");
    expect(place("960 by 1000")).toBe("right");
  });
  it("is under the board in an upright window", () => {
    expect(place("820 by 1180")).toBe("under");
    expect(place("768 by 1024")).toBe("under");
  });
  it("gives an upright tablet a board two thirds larger than the 385 it had", () => {
    expect(solve(ask("820 by 1180")).board.w).toBeGreaterThan(640);
  });
  it("gives the board the band's and the reactions' height in a short window", () => {
    const s = solve(ask("960 by 540"));
    expect(s.band.x).toBeGreaterThan(s.board.x + s.board.w);
    expect(s.board.w / 15).toBeGreaterThan(29);
  });
  it("draws one group in the middle of a very wide window", () => {
    const s = solve(ask("3440 by 1300"));
    const middle = WINDOWS["3440 by 1300"].width / 2;
    expect(Math.abs(s.board.x + s.board.w / 2 - middle)).toBeLessThanOrEqual(1);
    expect(s.down.x + s.down.w - s.across.x).toBeLessThan(2700);
  });
});

describe("newspaper columns", () => {
  const columns = (w: Window, shape: Shape) => {
    const s = solve(ask(w, shape));
    return [s.across.columns, s.down.columns];
  };
  it("show every clue of a 15 by 15 from 1920 wide, and of a 21 by 21 from 2560", () => {
    expect(columns("1440 by 900", FIFTEEN)).toEqual([1, 1]);
    for (const [w, p] of [
      ["1920 by 1080", "15 by 15"],
      ["2560 by 1300", "15 by 15"],
      ["2560 by 1300", "21 by 21"],
    ] as const) {
      const s = solve(ask(w, SHAPES[p]));
      const { across } = s;
      const each = (across.w - 20 * (across.columns - 1)) / across.columns;
      expect(across.columns, `${w} ${p}`).toBeGreaterThan(1);
      expect(
        listHeight(SHAPES[p].across, each, across.columns, 16),
        // The height is an estimate, a row or so either way.
      ).toBeLessThanOrEqual(across.h + 28);
    }
  });
  it("set a few clues in one column, whatever the room", () => {
    expect(columns("3440 by 1300", SHAPES["5 by 5"])).toEqual([1, 1]);
    expect(columns("3440 by 1300", SHAPES["9 by 9"])).toEqual([1, 1]);
  });
  it("stand Across and Down next to each other on one side that has the room", () => {
    const s = solve(ask("1440 by 900", FIFTEEN, { place: "right" }));
    expect(s.across.y).toBe(s.down.y);
    expect(s.down.x).toBeGreaterThan(s.across.x + s.across.w);
  });
});

describe("a person's own choice", () => {
  it("puts the clues where they say, while the board has a square to spare", () => {
    const at = (w: Window, shape = FIFTEEN) =>
      solve(ask(w, shape, { place: "sides" })).place;
    expect(at("1440 by 900")).toBe("sides");
    expect(at("768 by 1024", SHAPES["21 by 21"])).toBe("under");
  });
  it("moves the board's edge with the pointer, and leaves the outer edges", () => {
    for (const [w, place] of [
      ["1440 by 900", "sides"],
      ["1440 by 900", "right"],
      ["1440 by 900", "left"],
      ["1180 by 820", "right"],
    ] as const) {
      const was = solve(ask(w, FIFTEEN, { place }));
      const inward = 60;
      const now = solve(
        ask(w, FIFTEEN, { place, board: shareAfter(was, -inward) }),
      );
      const line = now.lines.at(-1)!;
      const out = line.side === "left" ? -1 : 1;
      expect(out * (was.lines.at(-1)!.x - line.x), `${w} ${place}`).toBeCloseTo(
        inward,
        -1,
      );
      const edges = (s: Solved) => [
        Math.min(s.board.x, s.across.x),
        Math.max(s.board.x + s.board.w, s.down.x + s.down.w),
      ];
      edges(now).forEach((edge, i) =>
        expect(Math.abs(edge - edges(was)[i]!), `${w} ${place}`).toBeLessThan(
          25,
        ),
      );
    }
  });
  it("stops at the largest board the window holds, and at half of it", () => {
    const base = solve(ask("1440 by 900"));
    expect(base.share).toBe(1);
    expect(shareAfter(base, 400)).toBe(1);
    expect(shareAfter(base, -4000)).toBe(0.5);
    const half = solve(ask("1440 by 900", FIFTEEN, { board: 0.5 }));
    expect(half.board.w / base.board.w).toBeCloseTo(0.5, 1);
    expectWhole(half, WINDOWS["1440 by 900"]);
  });
  it("holds at every share, window and place", () => {
    for (const w of windows)
      for (const place of ["sides", "right", "left", "under"] as const)
        for (const board of [0.5, 0.7, 0.95])
          for (const shape of Object.values(SHAPES))
            expectWhole(solve(ask(w, shape, { place, board })), WINDOWS[w]);
  });
});

describe("the finished room", () => {
  it("has the story on one side of the board and room for the clues on the other", () => {
    const s = solve(ask("1440 by 900"));
    expect(s.story.x).toBeGreaterThan(s.board.x + s.board.w);
    expect(s.spare!.x + s.spare!.w).toBeLessThan(s.board.x);
    expect(solve(ask("1180 by 820")).spare).toBeNull();
    expect(solve(ask("820 by 1180")).spare).toBeNull();
  });
});

describe("large text", () => {
  it("at 200% keeps every panel whole, and the board one a person can use", () => {
    for (const w of ["1920 by 1080", "2560 by 1300", "1600 by 900"] as const) {
      const s = solve(ask(w, FIFTEEN, { em: 32 }));
      expectWhole(s, WINDOWS[w]);
      expect(s.board.w / 15, w).toBeGreaterThan(25);
    }
  });
});
