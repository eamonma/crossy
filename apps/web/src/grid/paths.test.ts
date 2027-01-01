import { describe, expect, it } from "vitest";
import {
  barsPath,
  outlinePath,
  railsPath,
  rulesPath,
  runRect,
  squaresPath,
  linesBetween,
} from "./paths";

/** 0 1 2
 *  3 4 5
 *  6 7 8  */
const shape = { cols: 3, rows: 3 };

/** The unit-long segments a path of M, h, v, H and V draws, each named once, low end first. */
function segments(d: string): string[] {
  const out: string[] = [];
  let x = 0;
  let y = 0;
  const line = (nx: number, ny: number) => {
    const [x0, x1] = [Math.min(x, nx), Math.max(x, nx)];
    const [y0, y1] = [Math.min(y, ny), Math.max(y, ny)];
    for (let i = x0; i < x1; i += 36) out.push(`${i},${y0}h`);
    for (let j = y0; j < y1; j += 36) out.push(`${x0},${j}v`);
    x = nx;
    y = ny;
  };
  for (const [, op, args] of d.matchAll(/([MhvHV])([-\d. ]+)/g)) {
    const n = args!.trim().split(" ").map(Number);
    if (op === "M") [x, y] = [n[0]!, n[1]!];
    else if (op === "h") line(x + n[0]!, y);
    else if (op === "v") line(x, y + n[0]!);
    else if (op === "H") line(n[0]!, y);
    else line(x, n[0]!);
  }
  return out.sort();
}

describe("squaresPath: any set of squares as one fill", () => {
  it("draws one closed square each", () => {
    expect(squaresPath(shape, [0, 5])).toBe(
      "M0 0h36v36h-36Z" + "M72 36h36v36h-36Z",
    );
    expect(squaresPath(shape, [])).toBe("");
  });
});

describe("outlinePath: the edge of a set taken together", () => {
  it("an L has its own sides and nothing between its squares", () => {
    // 0, 3, 6 down the left and 7 beside the foot.
    expect(segments(outlinePath(shape, [0, 3, 6, 7]))).toEqual(
      [
        "0,0h",
        "0,0v",
        "36,0v",
        "0,36v",
        "36,36v",
        "0,72v",
        "36,72h",
        "72,72v",
        "0,108h",
        "36,108h",
      ].sort(),
    );
  });

  it("two squares at a row's end and the next row's start do not join", () => {
    expect(segments(outlinePath(shape, new Set([2, 3]))).length).toBe(8);
  });

  it("the whole grid is its frame", () => {
    const all = Array.from({ length: 9 }, (_, i) => i);
    expect(segments(outlinePath(shape, all)).length).toBe(12);
  });
});

describe("rulesPath: the hairlines", () => {
  it("a full grid is one line a rule, edge to edge", () => {
    expect(rulesPath({ cols: 2, rows: 1 })).toBe(
      "M0 0V36M36 0V36M72 0V36M0 0H72M0 36H72",
    );
  });

  it("no hairline stands in a void, and the squares beside it keep theirs", () => {
    // The corner square 0 is not part of the grid: its two outer sides go, its inner two stay.
    const full = segments(rulesPath(shape));
    const cut = segments(rulesPath(shape, new Set([0])));
    expect(full.filter((s) => !cut.includes(s))).toEqual(["0,0h", "0,0v"]);
    // Two voids side by side lose the side between them too.
    const pair = segments(rulesPath(shape, new Set([0, 1])));
    expect(pair).not.toContain("36,0v");
    expect(pair).toContain("0,36h");
  });
});

describe("barsPath: heavy edges a British barred grid ends entries with", () => {
  it("1 is the right edge, 2 the bottom, 3 both", () => {
    const bars = new Map<number, 1 | 2 | 3>([
      [0, 1],
      [4, 2],
      [8, 3],
    ]);
    expect(segments(barsPath(shape, bars))).toEqual(
      ["36,0v", "36,72h", "72,108h", "108,72v"].sort(),
    );
  });
});

describe("railsPath and runRect: marks along an entry", () => {
  it("an across rail runs under its squares, a down rail beside them, clear of the number", () => {
    expect(
      railsPath(shape, [
        { direction: "across", squares: [3, 4, 5] },
        { direction: "down", squares: [1, 4, 7] },
      ]),
    ).toBe("M3 70.2H105" + "M37.8 12V105");
  });

  it("a run's rectangle covers its first square to its last", () => {
    expect(runRect(shape, 3, 5)).toEqual({
      x: 0,
      y: 36,
      width: 108,
      height: 36,
    });
    expect(runRect(shape, 1, 7)).toEqual({
      x: 36,
      y: 0,
      width: 36,
      height: 108,
    });
  });
});

describe("the lines of a board that is drawn on", () => {
  it("are between two open squares, each once, and not along a black one or the edge", () => {
    // . . #
    // . . .
    const lines = linesBetween({ cols: 3, rows: 2, blocks: new Set([2]) });
    expect(lines.match(/M[^M]+/g)).toEqual([
      "M36 0v36",
      "M0 36h36",
      "M36 36h36",
      "M36 36v36",
      "M72 36v36",
    ]);
  });
});
