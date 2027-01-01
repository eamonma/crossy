// The one door a strip of boards comes in by (PROTOCOL.md section 12, "A strip of boards"): what a maker has is
// read, timed, held to the limits and cut in two, and what is refused is told to the maker alone.
import { describe, expect, it } from "vitest";
import { LIMITS, readStrip } from "@crossy/boards";
import { current, windowBox } from "@crossy/boards/looks";
import { toClientPuzzle } from "@crossy/protocol";
import type { ServerPuzzle, Solution } from "@crossy/protocol";
import { dressPuzzle } from "./dressing";

const PUZZLE: ServerPuzzle = {
  rows: 3,
  cols: 3,
  blocks: [0, 8],
  circles: [],
  clues: { across: [], down: [] },
  solution: [
    null,
    "A",
    "B",
    "C",
    "D",
    "E",
    "F",
    "G",
    null,
  ] as (Solution | null)[],
};
const GRID = { cols: 3, rows: 3, blocks: new Set([0, 8]) };
const SQUARE = "M0 0 L100 0 L100 100 L0 100 Z";
const FRAME = { x: 0, y: 0, w: 3, h: 3 };
const COLORS = { day: ["#14657a"], night: ["#0f4b60"] };
const drawing = {
  box: [0, 0, 300, 300],
  paths: [SQUARE],
  marks: [{ path: 0, size: [1, 3] }],
};
/** A square that grows, and then a word that lights. */
const made = (
  last: object = {},
  things: object[] = [{ id: "sea", drawing }],
) => ({
  things,
  boards: [
    { things: { sea: { shown: 1, frame: FRAME, colors: COLORS } } },
    {
      things: { sea: { state: 1 } },
      lit: { cells: [1, 2], line: "AB" },
      ...last,
    },
  ],
});
const dressed = (strip: unknown, puzzle = PUZZLE) => {
  const answer = dressPuzzle(puzzle, strip);
  if (!answer.ok) throw new Error(answer.refused.join());
  return answer;
};
const refused = (strip: unknown) => {
  const answer = dressPuzzle(PUZZLE, strip);
  return answer.ok ? [] : answer.refused;
};

describe("dressing a puzzle (PROTOCOL.md section 12, 'A strip of boards')", () => {
  it("INV-6: the first board is the puzzle's to everybody, and the whole strip waits with the answers", () => {
    const { puzzle, passedOver } = dressed(made());
    expect(passedOver).toEqual([]);
    expect(puzzle.art).toHaveLength(1);
    expect(puzzle.ending).toMatchObject({
      art: [],
      strip: { boards: [{}, { lit: { line: "AB" } }] },
    });
    const told = JSON.stringify(toClientPuzzle(puzzle));
    expect(told).toContain("#14657a");
    expect(told).not.toMatch(/ending|strip|boards|lit|AB|sea|state|size/);
  });

  it("every time is worked out here, so no player has that rule", () => {
    const [, last] = dressed(made()).puzzle.ending!.strip!.boards;
    expect(last).toMatchObject({
      ms: expect.any(Number),
      hold: 0,
      lit: { when: [expect.any(Number), 1] },
    });
  });

  it("the looks come through it whole, and are read again as they were sent", () => {
    for (const look of [current, windowBox]) {
      const { puzzle, passedOver } = dressed(look(GRID));
      expect(passedOver).toEqual([]);
      const sent = JSON.parse(JSON.stringify(puzzle.ending!.strip)) as unknown;
      expect(readStrip(sent)).toEqual(sent);
    }
  });

  it("takes the place of what the puzzle had on its board and at its end", () => {
    const had: ServerPuzzle = {
      ...PUZZLE,
      art: [{ picture: "a".repeat(64), alt: null, frame: FRAME }],
      ending: { art: [] },
    };
    const plain = { ...made(), boards: [{}, { lit: { cells: [1] } }] };
    expect(dressed(plain, had).puzzle).not.toHaveProperty("art");
    const still = { ...made(), boards: [made().boards[0], {}] };
    expect(dressed(still, had).puzzle).not.toHaveProperty("ending");
    expect(dressed(still, had).puzzle.art).toMatchObject([{ colors: COLORS }]);
  });

  it("says which limit a strip is over, by the numbers the players hold it to", () => {
    const boards = Array.from({ length: LIMITS.boards + 1 }, () => ({}));
    expect(refused({ things: [], boards })).toEqual(["boards"]);
    expect(refused(made({ ms: LIMITS.ms, hold: 1 }))).toEqual(["ms"]);
    const many = Array.from({ length: LIMITS.things + 1 }, (_, i) => ({
      id: `t${i}`,
      drawing,
    }));
    expect(refused(made({}, many))).toEqual(["things"]);
    const at = Array.from({ length: LIMITS.shapes + 1 }, () => [0, 0]);
    const heavy = { ...drawing, marks: [{ path: 0, at }] };
    expect(refused(made({}, [{ id: "sea", drawing: heavy }]))).toEqual([
      "shapes",
    ]);
    const long = {
      ...drawing,
      paths: [SQUARE, "M0 0".padEnd(LIMITS.bytes, " L1 1")],
    };
    expect(refused(made({}, [{ id: "sea", drawing: long }]))).toEqual([
      "bytes",
    ]);
  });

  it("a time nobody said counts too: five boards that each take the longest are over", () => {
    const word = { cells: [1, 2, 3, 4, 5, 6, 7] };
    const turns = Array.from({ length: 5 }, (_, i) => ({
      hold: 2000,
      dark: { to: i % 2 === 0 ? 1 : 0 },
      lit: i % 2 === 0 ? word : { cells: [] },
    }));
    expect(refused({ things: [], boards: [{}, ...turns] })).toEqual(["ms"]);
  });

  it("refuses what is no strip, and squares that hold no letter of this puzzle", () => {
    for (const nothing of [
      null,
      [],
      "a strip",
      {},
      { boards: [{}] },
      { boards: 5 },
    ])
      expect(refused(nothing)).not.toEqual([]);
    expect(refused({})).toEqual(["unreadable"]);
    expect(refused(made({ lit: { cells: [1, 9] } }))).toEqual(["squares"]);
    expect(refused(made({ gone: { cells: [8] } }))).toEqual(["squares"]);
  });

  it("tells the maker what was passed over, by where it was said, and keeps the rest", () => {
    const sea = { id: "sea", drawing };
    const fog = { id: "fog", video: "fog.mp4" };
    const { puzzle, passedOver } = dressed(
      made({ sound: "a gong" }, [sea, fog]),
    );
    expect(passedOver).toEqual(["things", "boards.1.sound"]);
    expect(puzzle.ending!.strip!.things).toHaveLength(1);
    const curve = { ...drawing, paths: [SQUARE, "M0 0 A5 5"] };
    expect(
      dressed(made({}, [{ id: "sea", drawing: curve }])).passedOver,
    ).toEqual(["things.0.drawing.paths.1"]);
  });
});
