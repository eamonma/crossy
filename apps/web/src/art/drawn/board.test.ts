// @vitest-environment happy-dom
// What a dressed board paints and in which order (PROTOCOL.md section 12, "Playing one": from the lowest up), and
// what of it is painted again.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ThingAt } from "@crossy/boards";
import type { Drawing } from "@crossy/protocol/boards";
import { BoardPainter, NOT_PAST } from "./board";
import type { Thing } from "./board";
import { recordCanvases } from "./canvas.test-util";
import type { Stroke } from "./canvas.test-util";

const SQUARES = { cols: 2, rows: 1, blocks: new Set([1]) };
const DAY = {
  square: [250, 250, 250],
  block: [30, 30, 30],
  letter: [30, 30, 30],
} as const;
const NIGHT = {
  square: [40, 50, 60],
  block: [0, 0, 0],
  letter: [240, 240, 240],
} as const;
const drawing = (marks = 1): Drawing => ({
  box: [0, 0, 100, 100],
  paths: ["M0 0 L100 0 L100 100 Z"],
  marks: Array.from({ length: marks }, (_, color) => ({ path: 0, color })),
});
const at = (id: string, over: Partial<ThingAt> = {}): ThingAt => ({
  id,
  shown: 1,
  way: "once",
  state: 0,
  strength: 1,
  colors: { day: [`${id} by day`], night: [`${id} by night`] },
  frame: { x: 0, y: 0, w: 2, h: 1 },
  ...over,
});

let done: Stroke[];
let sheet: HTMLCanvasElement;
let paint: CanvasRenderingContext2D;
beforeEach(() => {
  done = recordCanvases();
  sheet = document.createElement("canvas");
  paint = sheet.getContext("2d")!;
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const painterOf = (...things: Thing[]): BoardPainter => {
  const painter = new BoardPainter(SQUARES, things);
  painter.size(10, NOT_PAST);
  return painter;
};
/** What landed on the board's own canvas. */
const onSheet = (): string[] =>
  done
    .filter(({ on }) => on === sheet)
    .map(({ what, with: ink }) => (what === "drawImage" ? "picture" : ink));

describe("a dressed board at one moment", () => {
  it("is the bare squares, the things, what the letters need, the dark, and what lies over the dark", () => {
    const painter = painterOf(
      { id: "lamp", over: "dark", drawing: drawing() },
      { id: "sea", drawing: drawing() },
      { id: "bird", over: "letters", drawing: drawing() },
      { id: "sky", drawing: drawing() },
    );
    const things = ["lamp", "sea", "bird", "sky"].map((id) => at(id));
    painter.under(paint, { things, dark: 0.5 }, DAY, [0.4, 0]);
    expect(onSheet()).toEqual([
      "rgb(250 250 250 / 1)",
      "rgb(30 30 30 / 1)",
      "sea by day",
      "sky by day",
      "rgb(250 250 250 / 1)",
      expect.stringMatching(/^rgb\(13 12 24/),
      "lamp by day",
    ]);
    // In the dark there is less to be read, so less is held back.
    expect(done.filter(({ what }) => what === "fillRect")[0]!.see).toBeCloseTo(
      0.2,
    );
    done.length = 0;
    painter.over(paint, { things, dark: 0.5 }, DAY);
    expect(onSheet()).toEqual(["bird by day"]);
  });
  it("has its other colors by night, and only those", () => {
    painterOf({ id: "sea", drawing: drawing() }).under(
      paint,
      { things: [at("sea")], dark: 0 },
      NIGHT,
      null,
    );
    expect(onSheet().at(-1)).toBe("sea by night");
  });
  it("a thing that fades, or keeps to some squares, is one picture however many marks it has", () => {
    const painter = painterOf(
      { id: "sea", drawing: drawing(3) },
      { id: "sky", on: "black", drawing: drawing(3) },
    );
    const colors = { day: ["a", "b", "c"], night: ["a", "b", "c"] };
    painter.under(
      paint,
      {
        things: [at("sea", { strength: 0.5, colors }), at("sky", { colors })],
        dark: 0,
      },
      DAY,
      null,
    );
    expect(onSheet().slice(2)).toEqual(["picture", "picture"]);
    expect(
      done
        .filter(({ on, what }) => on === sheet && what === "drawImage")
        .map(({ see }) => see),
    ).toEqual([0.5, 1]);
    // And the squares it keeps to are cut out of it, not drawn over it.
    expect(done.some(({ how }) => how === "destination-in")).toBe(true);
  });
  it("one that comes over the squares shows through those that are open, and no more", () => {
    const painter = painterOf({ id: "sea", drawing: drawing() });
    const come = (shown: number): number => {
      done.length = 0;
      painter.under(
        paint,
        { things: [at("sea", { shown, way: "left" })], dark: 0 },
        DAY,
        null,
      );
      return onSheet().filter((one) => one === "picture").length;
    };
    expect([come(0.1), come(0.5), come(0.99)]).toEqual([1, 1, 2]);
  });
});

describe("what is painted again", () => {
  const MANY: Drawing = {
    box: [0, 0, 100, 100],
    paths: ["M0 0 L1 1"],
    marks: [
      ...Array.from({ length: 6 }, () => ({ path: 0 })),
      { path: 0, x: [0, 9] },
      ...Array.from({ length: 6 }, () => ({ path: 0 })),
    ],
  };
  const shapes = (): number =>
    done.filter(
      ({ what, with: ink }) => what === "fill" && ink.startsWith("sea"),
    ).length;
  it("is the mark that moves. Those under it and over it are kept as they are", () => {
    const painter = painterOf({ id: "sea", drawing: MANY });
    const draw = (state: number): number => {
      done.length = 0;
      painter.under(
        paint,
        { things: [at("sea", { state })], dark: 0 },
        DAY,
        null,
      );
      return shapes();
    };
    expect(draw(0)).toBe(13);
    // Once more, as what is to be kept is drawn apart.
    expect(draw(0.1)).toBe(13);
    expect([draw(0.2), draw(0.3), draw(0.4)]).toEqual([1, 1, 1]);
  });
  it("is nothing of a thing that stands still, and all of it at another size", () => {
    const painter = painterOf({ id: "sea", drawing: MANY });
    const draw = (): number => {
      done.length = 0;
      painter.under(paint, { things: [at("sea")], dark: 0 }, DAY, null);
      return shapes();
    };
    draw();
    draw();
    expect([draw(), draw()]).toEqual([0, 0]);
    painter.size(12, NOT_PAST);
    expect(draw()).toBe(13);
  });
});
