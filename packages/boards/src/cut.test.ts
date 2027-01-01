// INV-6: what everybody is sent while they solve says nothing of what comes after. `vectors/boards/cut.json` has
// the rule case by case, and this holds it for the looks.
import type { ArtLayer } from "@crossy/protocol";
import type {
  Drawing,
  DrawnLayer,
  Mark,
  Strip,
  Track,
} from "@crossy/protocol/boards";
import { describe, expect, it } from "vitest";
import { cutStrip, readLayers, readStrip, shapesAt, timed } from "./index";
import type { Cut, Frame, Matrix } from "./index";
import { current, windowBox } from "./looks/index";
import { pointsOf, wordsOf } from "./paths";
import { FIFTEEN, FIVE } from "./grids.test-util";

const LOOKS = { current, windowBox };
const cases = Object.entries(LOOKS).flatMap(([name, look]) =>
  Object.entries({ "15 by 15": FIFTEEN, "5 by 5": FIVE }).map(
    ([size, grid]) => [`${name}, ${size}`, look(grid)] as const,
  ),
);

/** Every key and every text in a value, however deep. */
function walk(value: unknown, found = new Set<string>()): Set<string> {
  if (typeof value === "string") found.add(value);
  else if (typeof value === "object" && value !== null)
    for (const [key, one] of Object.entries(value)) {
      if (!Array.isArray(value)) found.add(key);
      walk(one, found);
    }
  return found;
}
/** What a layer of `art` can say, and nothing else. */
const KNOWN = new Set([
  ...["drawing", "colors", "alt", "frame", "on", "strength", "picture"],
  ...["day", "night", "x", "y", "w", "h"],
  ...["box", "paths", "marks", "path", "glow", "color", "line", "cut"],
  ...["see", "at", "in", "black", "open"],
]);

/** Another way for everything in a drawing to go, from where it stands. */
function otherwise(drawing: Drawing): Drawing {
  const other = (track: Track | undefined): Track | undefined =>
    typeof track === "object" ? [track[0]!, track[0]! * 3 + 7, 0] : track;
  const mark = (one: Mark): Mark =>
    Object.fromEntries(
      Object.entries({
        ...one,
        ...(one.marks && { marks: one.marks.map(mark) }),
        x: other(one.x),
        y: other(one.y),
        turn: other(one.turn),
        size: other(one.size),
        line: other(one.line),
        see: other(one.see),
        ease: "settle",
      }).filter(([, value]) => value !== undefined),
    ) as unknown as Mark;
  return { ...drawing, marks: drawing.marks.map(mark) };
}

/** All that is painted, where it is on the grid, so that two ways to say one picture are the same. */
function painted(
  drawing: Drawing,
  state: number,
  colors: readonly string[],
  frame: Frame,
): unknown[] {
  const [bx, by, w, h] = drawing.box;
  const [across, down] = [(frame.w * 100) / w, (frame.h * 100) / h];
  const put = ([a, b, c, d, e, f]: Matrix, [x, y]: readonly [number, number]) =>
    [
      (a * x + c * y + e - bx) * across + frame.x * 100,
      (b * x + d * y + f - by) * down + frame.y * 100,
    ] as const;
  return shapesAt(drawing, state, colors).map((shape) => ({
    color: shape.color,
    see: shape.see,
    line: (shape.line ?? 0) * Math.hypot(shape.m[0], shape.m[1]),
    points: pointsOf(wordsOf(drawing.paths[shape.path!]!)!).map((point) =>
      put(shape.m, point),
    ),
  }));
}
function near(a: unknown, b: unknown, at = "it"): void {
  if (typeof b === "number")
    expect(Math.abs((a as number) - b), at).toBeLessThan(0.3);
  else if (typeof b === "object" && b !== null) {
    expect(Object.keys(a as object), at).toEqual(Object.keys(b));
    for (const [key, value] of Object.entries(b))
      near((a as Record<string, unknown>)[key], value, `${at}.${key}`);
  } else expect(a, at).toBe(b);
}

describe("cutStrip", () => {
  it.each(cases)(
    "INV-6: %s: `art` says only what `art` can say",
    (_, strip) => {
      const { art } = cutStrip(strip);
      const words = Object.values(strip.boards[0]!.things!).map(
        ({ alt }) => alt,
      );
      for (const said of walk(art))
        expect(
          KNOWN.has(said) ||
            words.includes(said) ||
            /^(#[0-9a-f]{6}|M[-\d].*)$/.test(said),
          said.slice(0, 40),
        ).toBe(true);
      // No place says when its turn comes, and no number is one of several.
      for (const layer of art as readonly DrawnLayer[]) {
        const places = (marks: DrawnLayer["drawing"]["marks"]): void =>
          marks.forEach((mark) => {
            for (const place of mark.at ?? [])
              expect(place.length).toBeLessThan(5);
            for (const key of ["color", "line", "see", "in"] as const)
              expect(["number", "undefined"]).toContain(typeof mark[key]);
            if (mark.marks) places(mark.marks);
          });
        places(layer.drawing.marks);
      }
    },
  );

  it.each(cases)(
    "INV-6: %s: every color and path of `art` is used",
    (_, strip) => {
      for (const { drawing, colors } of cutStrip(strip)
        .art as readonly DrawnLayer[]) {
        const [paths, inks] = [new Set<number>(), new Set<number>()];
        const look = (marks: typeof drawing.marks): void =>
          marks.forEach((mark) => {
            if (mark.in !== undefined) paths.add(mark.in);
            if (mark.marks) return look(mark.marks);
            if (mark.path !== undefined) paths.add(mark.path);
            inks.add(mark.color ?? 0);
          });
        look(drawing.marks);
        const upTo = (length: number) => Array.from({ length }, (_, i) => i);
        const sorted = (all: Set<number>) => [...all].sort((a, b) => a - b);
        expect(sorted(paths)).toEqual(upTo(drawing.paths.length));
        expect(sorted(inks)).toEqual(upTo(colors.day.length));
        expect(new Set(drawing.paths).size).toBe(drawing.paths.length);
      }
    },
  );

  it.each(cases)(
    "INV-6: %s: `art` is the same, byte for byte, whatever comes after",
    (_, strip) => {
      const art = (one: Strip): string => JSON.stringify(cutStrip(one).art);
      const first = strip.boards[0]!;
      const others: Strip[] = [
        { ...strip, boards: [first] },
        { ...strip, boards: [first, {}] },
        { ...strip, boards: [first, {}, { ms: 9000, dark: { to: 1 } }] },
        {
          ...strip,
          things: strip.things.map((thing) =>
            thing.drawing
              ? { ...thing, drawing: otherwise(thing.drawing), ms: 77 }
              : thing,
          ),
        },
        {
          things: [
            { id: "late", picture: "ab".repeat(32) },
            ...strip.things.map((thing) => ({ ...thing, id: `${thing.id}2` })),
          ],
          boards: [
            {
              things: Object.fromEntries(
                Object.entries(first.things!).map(([id, said]) => [
                  `${id}2`,
                  said,
                ]),
              ),
            },
            {
              things: { late: { shown: 1, frame: { x: 0, y: 0, w: 1, h: 1 } } },
            },
          ],
        },
      ];
      for (const other of others) expect(art(other)).toBe(art(strip));
    },
  );

  it.each(cases)(
    "%s: the ending begins with the board that was solved",
    (_, strip) => {
      const { art } = cutStrip(strip);
      for (const light of ["day", "night"] as const) {
        const before = strip.things.flatMap(({ id, drawing }) => {
          const on = strip.boards[0]!.things![id];
          return on && drawing
            ? painted(drawing, 0, on.colors![light], on.frame!)
            : [];
        });
        const solving = (art as readonly DrawnLayer[]).flatMap(
          ({ drawing, colors, frame }) =>
            painted(drawing, 0, colors[light], frame),
        );
        near(solving, before);
      }
    },
  );

  it.each(cases)("%s: what is sent is read as it was sent", (_, strip) => {
    const { art, ending } = cutStrip(strip);
    const sent = (value: unknown): unknown => JSON.parse(JSON.stringify(value));
    expect(readLayers(sent(art))).toEqual(art);
    expect(readStrip(sent(ending))).toEqual(ending);
  });

  it("INV-6: an ending is nowhere a layer, nor a drawing that moves a still one, in the types", () => {
    const sends = (art: readonly (ArtLayer | DrawnLayer)[] | null) => art;
    const { art, ending } = cutStrip(windowBox(FIVE));
    expect(sends(art)).toBe(art);
    // Each line below compiles only because it is refused.
    const refused = [
      // @ts-expect-error an ending is no list of layers
      () => sends(ending),
      // @ts-expect-error nor are its things
      () => sends(ending!.things),
      () =>
        sends([
          {
            // @ts-expect-error a drawing that can move is not one that cannot
            drawing: ending!.things[0]!.drawing!,
            colors: { day: [], night: [] },
            alt: null,
            frame: { x: 0, y: 0, w: 1, h: 1 },
          },
        ]),
      // @ts-expect-error a strip is no ending until it is cut
      (strip: Strip): Cut["ending"] => strip,
    ];
    expect(refused).toHaveLength(4);
  });

  it("leaves what it was given as it was", () => {
    const strip = timed(windowBox(FIVE));
    const before = JSON.stringify(strip);
    cutStrip(strip);
    expect(JSON.stringify(strip)).toBe(before);
  });
});
