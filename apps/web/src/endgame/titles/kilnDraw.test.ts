// @vitest-environment happy-dom
// The kiln board's letters (design/solve/REBUS.md R20, R21, R24): a rebus sets on the solve
// board's ladder, on the flat board and on a tile, and a single letter draws exactly as it did.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { schibstedAdvances } from "../../grid/parts/schibsted.test-util";
import { NO_HANDS } from "../../grid/hands";
import type { Hands } from "../../grid/hands";
import { A_HAND, handsOf } from "../../grid/hands.test-util";
import { handPath } from "../../grid/parts/handPath";
import type { KilnFrame, KilnTile } from "./fired";
import { KilnPainter, paintFrom } from "./kilnDraw";
import type { Paint, TileStills } from "./kilnDraw";

/** The square's side in the test's canvas, device px. */
const U = 100;

/** One line the kiln wrote, in its canvas's own px. */
interface Written {
  readonly text: string;
  readonly weight: number;
  readonly size: number;
  readonly x: number;
  readonly y: number;
  readonly tracking: number;
  readonly width: number;
}

let lines: Written[] = [];
/** And each path it filled. */
let paths: string[] = [];

/** A 2D context that keeps what it was asked to write, through the transform it was under. */
function recorder(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  let scale = 1;
  const own: Record<string, unknown> = {
    canvas,
    font: "",
    letterSpacing: "0px",
    fill: (path?: { d: string }) => {
      if (path !== undefined) paths.push(path.d);
    },
    setTransform: (a: number) => {
      scale = a;
    },
    fillText: (text: string, x: number, y: number) => {
      const font = /^(\d+) ([\d.]+)px/.exec(String(own["font"]));
      const weight = Number(font?.[1]);
      const size = Number(font?.[2]) * scale;
      const tracking = parseFloat(String(own["letterSpacing"])) * scale;
      const advances = schibstedAdvances(weight);
      lines.push({
        text,
        weight,
        size,
        x: x * scale,
        y: y * scale,
        tracking,
        width:
          [...text].reduce((sum, c) => sum + advances[c]!, 0) * size +
          (text.length - 1) * tracking,
      });
    },
  };
  return new Proxy(own, {
    get: (target, key) =>
      key in target ? target[key as string] : () => undefined,
    set: (target, key, value) => {
      target[key as string] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

beforeEach(() => {
  vi.stubGlobal(
    "Path2D",
    class {
      constructor(readonly d: string) {}
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    function (this: HTMLCanvasElement) {
      return recorder(this);
    } as never,
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const paint: Paint = {
  cellFill: "white",
  stroke: "silver",
  blockFill: "black",
  letterInk: "black",
  numInk: "gray",
  ground: "white",
  frameInk: "silver",
  tileInk: "black",
  sans: "sans-serif",
  rgb: () => [0.5, 0.5, 0.5],
};

const tile: KilnTile = {
  cell: 0,
  opacity: 1,
  lift: 0,
  glaze: 0,
  colors: [],
  turn: 0,
};

/** What the kiln writes for one square holding `value`: on the flat board, or on a tile. */
function written(
  value: string,
  on: "flat" | "tile",
  hands: Hands = NO_HANDS,
): readonly Written[] {
  lines = [];
  paths = [];
  const canvas = document.createElement("canvas");
  canvas.width = U;
  canvas.height = U;
  const frame: KilnFrame = {
    under: on === "tile" ? [tile] : [],
    over: [],
    veil: () => 0,
    wash: () => 0,
    animals: [],
    shelf: 0,
    band: null,
  };
  new KilnPainter({} as TileStills, () => null).draw(
    canvas.getContext("2d")!,
    paint,
    {
      cols: 1,
      rows: 1,
      blocks: new Set(),
      numbers: new Map(),
      letters: new Map([[0, value]]),
      hands,
      writers: null,
      colorOf: () => "gray",
    },
    { x: 0, y: 0, u: U },
    frame,
    { base: on === "flat", key: "test" },
  );
  return lines;
}

describe("D54 a letter written by hand", () => {
  for (const on of ["flat", "tile"] as const)
    it(`is what the kiln draws, and not its print, ${on}`, () => {
      expect(written("A", on, handsOf({ 0: A_HAND }))).toEqual([]);
      expect(paths).toEqual([handPath(A_HAND)]);
    });
});

const HARD = ["MOON", "WWWW", "WWWWWWWWWW", "HEART", "WATERMELON"];

describe("R24 the kiln sets a rebus on the ladder", () => {
  it("a single letter draws exactly as it did, on the board and on a tile", () => {
    const flat = written("W", "flat");
    expect(flat).toHaveLength(1);
    expect(flat[0]).toMatchObject({
      text: "W",
      weight: 500,
      size: 60,
      x: 50,
      y: 89,
      tracking: 0,
    });
    const onTile = written("W", "tile");
    expect(onTile).toHaveLength(1);
    expect(onTile[0]).toMatchObject({ text: "W", weight: 600, tracking: 0 });
    // A tile's letter is set in its sprite's own units, 1.2 squares wide.
    expect(onTile[0]!.size).toBeCloseTo(72);
    expect(onTile[0]!.x).toBeCloseTo(60);
    expect(onTile[0]!.y).toBeCloseTo(94.8);
  });

  for (const on of ["flat", "tile"] as const) {
    it(`breaks onto the ladder's lines, ${on}`, () => {
      const texts = (value: string) => written(value, on).map((l) => l.text);
      expect(texts("CAT")).toEqual(["CAT"]);
      expect(texts("HEART")).toEqual(["HEA", "RT"]);
      expect(texts("WATERMELON")).toEqual(["WATER", "MELON"]);
    });

    it(`R21 every line fits the square's ink width, tracked and centred, ${on}`, () => {
      for (const value of HARD)
        for (const line of written(value, on)) {
          expect(line.width, line.text).toBeLessThanOrEqual((32 / 36) * U);
          expect(line.tracking, line.text).toBeCloseTo(line.size * 0.03, 3);
          expect(line.x, line.text).toBeCloseTo(U / 2);
          expect(line.y, line.text).toBeLessThanOrEqual((34 / 36) * U);
        }
    });
  }
});

describe("the board's paint", () => {
  it("is read from the board's own tokens, with one change to the page for all of it", () => {
    const board = document.createElement("div");
    for (const [name, color] of [
      ["--cell-default", "rgb(1, 2, 3)"],
      ["--stroke", "rgb(4, 5, 6)"],
      ["--letter", "rgb(7, 8, 9)"],
    ] as const)
      board.style.setProperty(name, color);
    document.body.append(board);
    let put = 0;
    const append = board.append.bind(board);
    board.append = (...nodes) => {
      put += 1;
      append(...nodes);
    };
    const paint = paintFrom(board);
    expect(put).toBe(1);
    expect(board.childNodes).toHaveLength(0);
    expect(paint).toMatchObject({
      cellFill: "rgb(1, 2, 3)",
      stroke: "rgb(4, 5, 6)",
      letterInk: "rgb(7, 8, 9)",
      // A board that says no color for its frame has its lines' own.
      frameInk: "rgb(4, 5, 6)",
      blockFill: "black",
    });
    board.remove();
  });
});
