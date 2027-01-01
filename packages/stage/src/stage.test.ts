// What holds of every show, whoever wrote it: nothing throws, nothing but paths and plain words comes through,
// and every letter is back at the end.
import { describe, expect, it } from "vitest";
import {
  faultsOf,
  lengthOf,
  openStage,
  readShow,
  sceneAt,
  sceneSvg,
} from "./index";

const ROWS = ["CAT", "O#O", "WIN"];

/** The same numbers each time. */
function dice(seed: number): (most: number) => number {
  let n = seed * 7919 + 1;
  return (most) => (n = (n * 48271) % 2147483647) % most;
}
const WHO = [
  "letters",
  "squares",
  "cells",
  "board",
  "letter 0 0",
  "square 1 1",
  "letters of CAT",
  "letters in column 0",
  "bag",
  "nobody",
  ["letters of WIN", "bag"],
  7,
];
const PLAIN = [0, 1, -3, 1e12, 0.4, NaN, "x", null, undefined, [], {}, true];
/** A show as a careless director writes one. */
function anyShow(seed: number): unknown {
  const roll = dice(seed);
  const one = <T>(all: readonly T[]): T => all[roll(all.length)]!;
  const number = (): unknown => (roll(6) === 0 ? one(PLAIN) : roll(80) / 8 - 2);
  const place = (): unknown =>
    roll(6) === 0 ? one(PLAIN) : [number(), number()];
  return {
    home: number(),
    still: number(),
    props: [
      {
        id: "bag",
        at: place(),
        shapes: [{ path: "M0 0 L1 0 L1 1 Z", color: "#8a4b22" }],
      },
      one(PLAIN),
    ],
    events: Array.from({ length: 30 }, () => {
      const event: Record<string, unknown> = { at: number(), who: one(WHO) };
      for (const name of [
        "for",
        "row",
        "hop",
        "turn",
        "swing",
        "size",
        "see",
        "shake",
        "glow",
        "eyes",
        "paper",
        "each",
        "dark",
      ])
        if (roll(4) === 0) event[name] = number();
      for (const name of ["to", "by", "torch", "pivot", "look"])
        if (roll(5) === 0) event[name] = place();
      if (roll(5) === 0) event["look"] = one(WHO);
      if (roll(5) === 0) event["color"] = one(["#d8352a", "red", "#1d2a4d"]);
      return event;
    }),
  };
}

describe("any show at all", () => {
  it("is read and played without a throw, and every letter is back at its end", () => {
    const bare = JSON.stringify(sceneAt(readShow({})!, ROWS, 0));
    for (let seed = 0; seed < 400; seed += 1) {
      const given = anyShow(seed);
      const show = readShow(given)!;
      const stage = openStage(show, ROWS);
      const length = lengthOf(show);
      expect(length).toBeLessThanOrEqual(15_000);
      for (let part = 0; part < 1; part += 0.13) {
        const scene = stage.at(length * part);
        expect(JSON.stringify(scene)).not.toMatch(/null,null|NaN/);
        expect(sceneSvg(scene, ROWS)).not.toMatch(/NaN|undefined/);
      }
      for (const ms of [length - 100, length, length + 1, 1e9])
        expect(JSON.stringify(stage.at(ms)), `seed ${seed}, ${ms} ms`).toBe(
          bare,
        );
      expect(faultsOf(given, ROWS)).toBeInstanceOf(Array);
    }
  });

  it("goes on from one moment to the next with no letter jumping home", () => {
    for (let seed = 0; seed < 60; seed += 1) {
      const show = readShow(anyShow(seed))!;
      const stage = openStage(show, ROWS);
      const at = (ms: number) =>
        stage
          .at(ms)
          .painted.find((one) => one.what === "letter" && one.n === 0);
      const [a, b] = [at(show.home * 1000), at(show.home * 1000 + 1)];
      if (a?.what !== "letter" || b?.what !== "letter") continue;
      // A tremble is quick, and nothing else may be.
      if (show.events.some(({ shake }) => shake !== undefined)) continue;
      expect(Math.hypot(a.at.x - b.at.x, a.at.y - b.at.y)).toBeLessThan(0.01);
    }
  });

  it("no word of a prop's, no link and no markup comes through", () => {
    const show = readShow({
      home: 3,
      title: "<b>",
      props: [
        {
          id: '"><script>alert(1)</script>',
          at: [0, 0],
          href: "https://example.test",
          shapes: [
            {
              path: "M0 0 L1 1",
              color: "#000000",
              text: "hello",
              fill: "url(x)",
            },
          ],
        },
      ],
      events: [
        { at: 1, who: '"><script>alert(1)</script>', see: 1, say: "hello" },
        { at: 1, who: "letters of <b>", see: 1 },
      ],
    })!;
    expect(JSON.stringify(show)).not.toMatch(/script|http|hello|<|url/);
    expect(show.events).toEqual([{ at: 1, for: 0, who: ["prop 0"], see: 1 }]);
    const svg = sceneSvg(sceneAt(show, ROWS, 2000), ROWS);
    expect(svg).not.toMatch(/script|http(?!:\/\/www\.w3\.org)|hello|href/);
  });
});

describe("what a director is told", () => {
  it("names what was passed over and who is not there", () => {
    const faults = faultsOf(
      {
        home: 3,
        props: [
          {
            id: "bag",
            at: [0, 0],
            shapes: [{ path: "M0 0 A1 1 0 0 1 2 2", color: "#000000" }],
          },
          {
            id: "hat",
            at: [0, 0],
            shapes: [{ path: "M0 0 L1 1", color: "red" }],
          },
        ],
        events: [
          { at: 1, who: "letter 1 1", turn: 9 },
          { at: 1, who: "letters of DOG", turn: 9 },
          { at: 1, who: "bag", see: 1 },
          { at: 1, sound: "trumpet" },
          { at: 7, who: "letters", turn: 9 },
        ],
      },
      ROWS,
    );
    expect(faults).toEqual([
      'the path "M0 0 A1 1 0 0 1 2 2" of "bag" cannot be read: M, L, Q, C and Z alone, absolute, each written out',
      '"red" is no color of "hat": #rrggbb',
      'the prop "bag" has nothing to draw',
      'the prop "hat" has nothing to draw',
      'nobody is "bag"',
      'there is no sound "trumpet"',
      "what begins at 7 is after home, and never happens",
      'nobody is "letter 1 1"',
      "there is no answer DOG",
    ]);
  });
  it("says nothing of a show that is sound", () => {
    expect(
      faultsOf({ home: 3, events: [{ at: 1, who: "letters", turn: 9 }] }, ROWS),
    ).toEqual([]);
  });
  it("says so when there was no show, or too much of one", () => {
    expect(faultsOf([], ROWS)).toEqual(["that was no show"]);
    const events = Array.from({ length: 161 }, () => ({ at: 1, sound: "pop" }));
    expect(faultsOf({ home: 3, events }, ROWS)).toEqual([
      "only the first 160 of 161 events are read",
    ]);
  });
});

describe("a scene as a picture", () => {
  const show = readShow({
    home: 5,
    props: [
      {
        id: "a",
        at: [1, 1],
        shapes: [{ path: "M0 0 L1 1", color: "#e0733d", line: 0.1 }],
      },
    ],
    events: [
      { at: 0, who: "a", see: 1 },
      { at: 0, who: "square 1 1", eyes: 1, glow: 1 },
      { at: 0, who: "letter 0 0", paper: 1 },
      { at: 0, for: 0.2, dark: 1, torch: [0, 0, 1] },
    ],
  })!;
  it("has each letter, the prop, the eyes, the scrap and the dark", () => {
    const svg = sceneSvg(sceneAt(show, ROWS, 2000), ROWS);
    expect(svg.match(/<text/g)!.length).toBe(8 + 3);
    expect(svg).toContain('d="M0 0 L1 1"');
    expect(svg).toContain("#f1ede2");
    expect(svg).toContain("#f0a8b8");
    expect(svg).toContain("<mask");
  });
  it("is another by night", () => {
    const at = sceneAt(show, ROWS, 2000);
    expect(sceneSvg(at, ROWS, { light: "night" })).not.toBe(sceneSvg(at, ROWS));
  });
});
