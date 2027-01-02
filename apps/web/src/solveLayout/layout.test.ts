import { describe, expect, it } from "vitest";
import { listHeight, placesOf, shareAfter, solve, usualPlace } from "./layout";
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
  keys: 0,
  ...more,
});
const panels = (s: Solved): Rect[] => [
  s.board,
  s.tray,
  s.band,
  ...(s.across === null ? [] : [s.across]),
  ...(s.down === null ? [] : [s.down]),
];
/** Where the keys leave the lists a place, which is everywhere but over an upright board. */
const listsOf = (s: Solved) => ({ across: s.across!, down: s.down! });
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
  it("gives the reactions the room a toast needs to lie over them and nothing else", () => {
    for (const w of windows)
      for (const keys of [0, 151]) {
        const { tray } = solve(ask(w, FIFTEEN, { keys }));
        expect(tray.w, w).toBeGreaterThanOrEqual(260);
        expect(tray.h, w).toBeGreaterThanOrEqual(36);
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
        const { across, down } = listsOf(
          solve(ask(w, of(15, 15, each, letters))),
        );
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
    const { across, down } = listsOf(s);
    expect(down.x + down.w - across.x).toBeLessThan(2700);
  });
});

describe("newspaper columns", () => {
  const columns = (w: Window, shape: Shape) => {
    const { across, down } = listsOf(solve(ask(w, shape)));
    return [across.columns, down.columns];
  };
  it("show every clue of a 15 by 15 from 1920 wide, and of a 21 by 21 from 2560", () => {
    expect(columns("1440 by 900", FIFTEEN)).toEqual([1, 1]);
    for (const [w, p] of [
      ["1920 by 1080", "15 by 15"],
      ["2560 by 1300", "15 by 15"],
      ["2560 by 1300", "21 by 21"],
    ] as const) {
      const { across } = listsOf(solve(ask(w, SHAPES[p])));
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
    const { across, down } = listsOf(
      solve(ask("1440 by 900", FIFTEEN, { place: "right" })),
    );
    expect(across.y).toBe(down.y);
    expect(down.x).toBeGreaterThan(across.x + across.w);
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
        Math.min(s.board.x, listsOf(s).across.x),
        Math.max(s.board.x + s.board.w, listsOf(s).down.x + listsOf(s).down.w),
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

/** Three rows of keys, their rule and their padding (styles.css, --keys-block). */
const KEYS = 151;
const TOUCH = {
  "768 by 1024": room(768, 1024),
  "820 by 1180": room(820, 1180),
  "951 by 580": room(951, 580),
  "960 by 1000": room(960, 1000),
  "1024 by 768": room(1024, 768),
  "1032 by 1376": room(1032, 1376),
  "1133 by 744": room(1133, 744),
  "1180 by 820": room(1180, 820),
  "1376 by 1032": room(1376, 1032),
  "1920 by 1080": room(1920, 1080),
};
type Tablet = keyof typeof TOUCH;
const tablets = Object.keys(TOUCH) as Tablet[];
const over = (at: Tablet, shape = FIFTEEN, more: Partial<Ask> = {}): Ask => ({
  ...TOUCH[at],
  em: 16,
  shape,
  place: null,
  board: null,
  keys: KEYS,
  ...more,
});
/** The room the keys leave, laid out as any window of that size. */
const plain = (at: Ask): Ask => ({ ...at, height: at.height - KEYS, keys: 0 });

describe("while the on-screen keys stand (W8)", () => {
  it.each(
    tablets.flatMap((w) =>
      Object.entries(SHAPES).map(([p, shape]) => [w, p, shape] as const),
    ),
  )(
    "%s, %s: nothing overlaps or leaves the page, and the board is no smaller than without the arrangement",
    (w, _p, shape) => {
      for (const place of [null, "sides", "right", "left", "under"] as const) {
        const at = over(w, shape, { place });
        const s = solve(at);
        expectWhole(s, plain(at));
        // Against the page's own choice, where the person's waits.
        const held = place !== null && placesOf(true).includes(place);
        expect(s.board.w).toBeGreaterThanOrEqual(
          solve({ ...plain(at), place: held ? place : null }).board.w,
        );
      }
    },
  );
  it("holds the board still whatever the clues", () => {
    for (const w of tablets) {
      const at = (each: number, letters: number) => {
        const s = solve(over(w, of(15, 15, each, letters)));
        return [s.board, s.band, s.tray, s.across?.x, s.down?.x];
      };
      expect(at(15, 5), w).toEqual(at(44, 170));
    }
  });
  it("sideways gives the board the whole height, with the clue, the lists next to each other and the reactions beside it", () => {
    for (const w of [
      "951 by 580",
      "1024 by 768",
      "1133 by 744",
      "1180 by 820",
      "1376 by 1032",
    ] as const)
      for (const shape of [FIFTEEN, SHAPES["21 by 21"]]) {
        const at = over(w, shape);
        const s = solve(at);
        const { across, down } = listsOf(s);
        expect(s.board.h, w).toBeGreaterThan(
          plain(at).height - 16 - shape.rows,
        );
        const right = s.board.x + s.board.w;
        for (const panel of [s.band, across, down, s.tray])
          expect(panel.x, w).toBeGreaterThanOrEqual(right);
        expect(across.y).toBe(down.y);
        expect(down.x).toBeGreaterThan(across.x + across.w);
        expect(s.band.y + s.band.h).toBeLessThanOrEqual(across.y);
        expect(across.y + across.h).toBeLessThanOrEqual(s.tray.y);
      }
  });
  it("held up gives the board the whole width, or all the height the rest leaves, then the clue and the reactions, and puts the lists behind a button", () => {
    for (const w of ["768 by 1024", "820 by 1180"] as const)
      for (const shape of [FIFTEEN, SHAPES["21 by 21"]]) {
        const at = over(w, shape);
        const s = solve(at);
        expect(s.board.w, w).toBeGreaterThan(
          Math.min(at.width - 32, plain(at).height - 16 - 52 - 56) - shape.cols,
        );
        expect([s.across, s.down]).toEqual([null, null]);
        expect(s.band.y).toBeGreaterThanOrEqual(s.board.y + s.board.h);
        expect(s.tray.y).toBeGreaterThanOrEqual(s.band.y + s.band.h);
      }
  });
  it("leaves a puzzle small enough for its largest square as it was", () => {
    const at = over("1180 by 820", SHAPES["5 by 5"]);
    // All but the line that drags its size, which waits.
    expect({ ...solve(at), lines: null }).toEqual({
      ...solve(plain(at)),
      lines: null,
    });
  });
  it("keeps a chosen side, and the other choices wait", () => {
    for (const w of ["820 by 1180", "1180 by 820"] as const) {
      const auto = solve(over(w));
      for (const place of ["left", "right"] as const) {
        const s = solve(over(w, FIFTEEN, { place }));
        expect(s.place, w).toBe(place);
        expect(s.across!.x < s.board.x, w).toBe(place === "left");
      }
      for (const more of [
        { place: "sides" },
        { place: "under" },
        { board: 0.6 },
      ] as const)
        expect(solve(over(w, FIFTEEN, more)), w).toEqual(auto);
      expect(auto.lines).toEqual([]);
    }
    expect(placesOf(true)).toEqual(["right", "left"]);
    expect(placesOf(false)).toEqual(["sides", "right", "left", "under"]);
  });
  it("after a finish keeps every panel where it was, and the story has the room the keys left", () => {
    for (const w of tablets)
      for (const shape of Object.values(SHAPES))
        for (const place of [null, "left", "right"] as const) {
          const at = over(w, shape, { place });
          const was = solve(at);
          const now = solve({ ...at, freed: true });
          expect({ ...now, story: null, spare: null }).toEqual({
            ...was,
            story: null,
            spare: null,
          });
          expectWhole(now, TOUCH[w]);
          expect(now.story.y + now.story.h, w).toBeGreaterThanOrEqual(
            TOUCH[w].height - 9,
          );
          expect(now.story.h, w).toBeGreaterThanOrEqual(200);
        }
  });
});
