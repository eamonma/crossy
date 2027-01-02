// The full house lifts each person's first square (design/post-game/ENDGAME.md 5.9;
// vectors/endgame/titles/detect.json). It is the room's moment: its squares rise as bisque through
// its card and, by ruling 51, leave no tile at rest, where the board's own mosaic shows each in
// its person's colour. Its animal stands by its last square, not the middle, and the manifest says
// it has squares, as detect.json does. Its squares run the board's height, so its names go in the
// band, as any deed's do when the board has no room for them.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ANIMALS, ANIMAL_KINDS } from "./animals";
import { CAST, colorOf, nameOf } from "./fixture.test-util";
import { nameTagAt } from "./ease";
import { restTiles, tilesOf } from "./glaze";
import type { SaidTitle } from "./reader";
import { boardOf, restSpots } from "./restSpots";
import { TIMING, buildSequence, positionAt } from "./sequence";

const here = dirname(fileURLToPath(import.meta.url));
const detect = JSON.parse(
  readFileSync(
    resolve(here, "../../../../../vectors/endgame/titles/detect.json"),
    "utf8",
  ),
) as { cases: { then: { candidates: { kind: string; cells: number[] }[] } }[] };

/** Each person's first square, in the order they got in. */
const FIRSTS = [7, 0, 20, 13, 24, 2];

const FULL_HOUSE: SaidTitle = {
  kind: "full-house",
  userIds: [],
  atSeconds: 54,
  cells: FIRSTS,
  name: "The whole gang",
  line: "All six of us got a square on the board.",
};

describe("the full house lights each person's first square", () => {
  it("has squares in the manifest because its rule lifts some (detect.json)", () => {
    const lifts = new Map<string, boolean>();
    for (const c of detect.cases)
      for (const x of c.then.candidates)
        lifts.set(x.kind, (lifts.get(x.kind) ?? false) || x.cells.length > 0);
    for (const [kind, k] of Object.entries(ANIMALS.kinds))
      if (lifts.has(kind)) expect(k.squares, kind).toBe(lifts.get(kind));
    expect(ANIMALS.kinds["full-house"]!.squares).toBe(true);
  });

  it("lifts exactly its squares through its card, in bisque, and rests no tile (ruling 51)", () => {
    const seq = buildSequence({
      titles: [FULL_HOUSE],
      solo: false,
      beat: TIMING.beat,
      first: TIMING.liveFirst,
      closing: "We solved the puzzle.",
      cast: CAST,
      nameOf,
    })!;
    const card = seq.cards.find((c) => c.kind === "reveal")!;
    const beat = card.steps.find((s) => s.step === "beat")!;
    const t = (beat.start + beat.end) / 2;
    const up = tilesOf({
      seq,
      pos: positionAt(seq, t),
      t,
      reduced: false,
      colorOf,
    });
    expect(up.map((x) => x.cell)).toEqual(FIRSTS);
    for (const x of up) {
      expect(x.lift).toBe(1);
      expect(x.colors).toEqual([]);
    }
    expect(restTiles([FULL_HOUSE], colorOf)).toEqual([]);
  });

  it("stands its animal by its last square, not the middle", () => {
    const board = boardOf(["#AAAA", "AAAAA", "AAAAA", "AAAAA", "AAAA#"]);
    const has = (k: string) => ANIMAL_KINDS.has(k);
    // The middle is as far from 0 as from 24, and a tie goes to the lower square.
    expect(restSpots(board, [{ ...FULL_HOUSE, cells: [] }], has)).toEqual([
      { block: 0 },
    ]);
    expect(
      restSpots(board, [{ ...FULL_HOUSE, cells: [1, 12, 22] }], has),
    ).toEqual([{ block: 24 }]);
  });

  it("names its people in the band: squares from the top row to the bottom leave the board no room", () => {
    // A 5 by 5 board: 2 is on the top row, 24 the bottom.
    expect(nameTagAt(FIRSTS, 5, 5)).toBeNull();
    // Near the top and clear of the bottom: under the squares.
    expect(nameTagAt([1, 6], 5, 5)).toEqual({ x: 1.5, row: 2, below: true });
    // Lower down: above them.
    expect(nameTagAt([16, 21], 5, 5)).toEqual({ x: 1.5, row: 3, below: false });
  });
});
