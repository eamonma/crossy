// Where each title's porcelain animal stands once the board rests (design/post-game/ENDGAME.md
// 5.9, ruling 57): held to vectors/endgame/titles/rest-spots.json, which iOS and Android read too.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ANIMAL_KINDS } from "./animals";
import { boardOf, restSpots } from "./restSpots";
import type { Spot } from "./restSpots";

const here = dirname(fileURLToPath(import.meta.url));
const vector = JSON.parse(
  readFileSync(
    resolve(here, "../../../../../vectors/endgame/titles/rest-spots.json"),
    "utf8",
  ),
) as {
  cases: {
    name: string;
    given: {
      grid: string[];
      titles: { kind: string; cells: number[] }[];
    };
    then: (Spot | null)[];
  }[];
};

describe("an animal at rest stands near its deed, never on a letter (rest-spots.json)", () => {
  for (const c of vector.cases)
    it(c.name, () => {
      const board = boardOf(c.given.grid);
      const has = (kind: string) => ANIMAL_KINDS.has(kind);
      expect(restSpots(board, c.given.titles, has)).toEqual(c.then);
    });

  it("every spot is a black square or the shelf: no animal covers a letter", () => {
    for (const c of vector.cases) {
      const board = boardOf(c.given.grid);
      for (const spot of restSpots(board, c.given.titles, () => true))
        if (spot !== null && "block" in spot)
          expect(board.blocks.has(spot.block)).toBe(true);
    }
  });
});
