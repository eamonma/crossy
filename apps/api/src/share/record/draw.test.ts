// The pictures themselves, looked at a point at a time.
import { describe, expect, it } from "vitest";
import { Resvg } from "@resvg/resvg-js";
import { NUMBERS } from "@crossy/long-player";
import { draw } from "./draw";
import { groundOf } from "./ground";
import { setOut } from "./setOut";
import { SHAPES } from "./solve";
import type { Shape, SharedSolve } from "./solve";

/** Three by three, the middle black: Ada has the top row and Grace the rest. */
const SOLVE: SharedSolve = {
  title: "Second Breakfast",
  facts: ["22 Dec 2026", "41 min"],
  ...{ rows: 3, cols: 3, mask: ["...", ".#.", "..."] },
  people: [
    { name: "Ada", slot: 0, persona: "a wanderer" },
    { name: "Grace", slot: 1, persona: "a metronome" },
  ],
  squares: [0, 0, 0, 1, null, 1, 1, 1, 1],
  order: [0, 1, 2, 3, 5, 6, 7, 8],
  instead: { name: "Someone", title: "3 × 3 crossword" },
};
interface Seen {
  readonly wide: number;
  readonly tall: number;
  at(x: number, y: number): readonly number[];
}
function look(picture: Uint8Array, [w, h]: readonly [number, number]): Seen {
  const href = `data:image/png;base64,${Buffer.from(picture).toString("base64")}`;
  const { pixels, width, height } = new Resvg(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><image href="${href}" width="${w}" height="${h}"/></svg>`,
  ).render();
  return {
    ...{ wide: width, tall: height },
    at: (x, y) => {
      const i = (Math.round(y) * width + Math.round(x)) * 4;
      return [...pixels.subarray(i, i + 3)];
    },
  };
}
const seen = (shape: Shape, dark = false, solve = SOLVE): Seen =>
  look(draw({ solve, shape, dark }), SHAPES[shape]);
const rgb = (hex: string): number[] =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const far = (a: readonly number[], b: readonly number[]): number =>
  Math.max(...a.map((v, i) => Math.abs(v - b[i]!)));
const { people, disc } = NUMBERS.colours.day;

describe("a shared picture", { timeout: 30_000 }, () => {
  it.each(Object.entries(SHAPES))("%s is a PNG of its size", (shape, size) => {
    const picture = draw({ solve: SOLVE, shape: shape as Shape, dark: false });
    const view = Buffer.from(picture);
    expect(view.toString("latin1", 1, 4)).toBe("PNG");
    expect([view.readUInt32BE(16), view.readUInt32BE(20)]).toEqual([...size]);
  });

  it.each([
    ["wide", false],
    ["tall", true],
  ] as const)(
    "has every square in the colour of whoever placed it, by day and on a dark ground (%s)",
    (shape, dark) => {
      const picture = seen(shape, dark);
      const [x, y, side] = setOut(SOLVE, shape).board;
      const cell = side / 3;
      for (const [i, who] of SOLVE.squares.entries()) {
        const at = picture.at(
          x + ((i % 3) - 1) * cell,
          y + (Math.floor(i / 3) - 1) * cell,
        );
        const own = rgb(who === null ? disc : people[who]!);
        // The clay under the glaze and the light on it move a colour a little, and no two people's are this near.
        expect(far(at, own), String(i)).toBeLessThan(35);
      }
    },
  );

  it("lies on the ground the page has, with no edge to be seen", () => {
    for (const dark of [false, true]) {
      const ground = rgb(groundOf(dark));
      const picture = seen("page", dark);
      const [w, h] = SHAPES.page;
      for (const x of [0, w / 2, w - 1])
        for (const y of [0, h - 1])
          expect(far(picture.at(x, y), ground)).toBeLessThan(3);
    }
    expect(groundOf(true)).not.toBe(groundOf(false));
  });

  it("has the board bare and nobody on it for a game with no log", () => {
    const nobody = {
      ...SOLVE,
      facts: ["22 Dec 2026"],
      people: [],
      squares: SOLVE.squares.map(() => null),
      order: [],
    };
    const picture = seen("wide", false, nobody);
    const [x, y, side] = setOut(nobody, "wide").board;
    const white = picture.at(x - side / 3, y - side / 3);
    expect(far(white, rgb(groundOf(false)))).toBeLessThan(12);
  });

  it("writes something for a name no face can say", () => {
    const named = (name: string) =>
      draw({
        solve: {
          ...SOLVE,
          people: [{ ...SOLVE.people[0]!, name }, SOLVE.people[1]!],
        },
        ...{ shape: "wide", dark: false },
      });
    expect(named("🎉")).toEqual(named("Someone"));
  });

  it("is the same bytes for the same solve", () => {
    const asked = { solve: SOLVE, shape: "wide", dark: false } as const;
    expect(draw(asked)).toEqual(draw(asked));
  });
});
