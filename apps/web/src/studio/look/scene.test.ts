// What the Look step draws is what publishing sends, and where the clock is among the boards.
import { describe, expect, it } from "vitest";
import { Looks, compile, derive } from "@crossy/studio";
import type { Look } from "@crossy/protocol/studio";
import { drawn } from "../contracts/fakes";
import { boardOf, sceneOf, whereAt } from "./scene";

const document = {
  ...drawn(["CAT", "O#E", "TEN"]),
  meta: { title: "T", byline: "" },
};
const clued = {
  ...document,
  answers: Object.fromEntries(
    derive(document).entries.map(({ letters }) => [
      letters!,
      {
        clues: [
          {
            id: letters!,
            parts: [{ t: "Clue" }],
            source: "maker" as const,
            accepted: true,
          },
        ],
      },
    ]),
  ),
};
const scene = (look: Look) => sceneOf(look, boardOf(clued, derive(clued)));

describe("a dressed puzzle as it is drawn", () => {
  it("is the strip of boards that publishing sends, whatever the maker put there", () => {
    let look = Looks.dress(undefined, "window-box");
    look = Looks.putOn(
      look,
      1,
      { id: "petals", drawn: "squares" },
      { "open/0/0": "#ffc9a3" },
    );
    look = Looks.setOn(look, 1, { "board/lit": { line: "TEN" } });
    look = Looks.addBetween(look, 1, 0.4, "m", clued.grid);
    expect(scene(look).strip).toEqual(compile({ ...clued, look }).look);
  });

  it("has every letter and number of the grid, and knows when one is missing", () => {
    const board = boardOf(clued, derive(clued));
    expect([...board.letters.values()].join("")).toBe("CATOETEN");
    expect(board.filled).toBe(true);
    expect([...board.puzzle.blocks]).toEqual([4]);
    const open = drawn(["CA.", "O#E", "TEN"]);
    expect(boardOf(open, derive(open)).filled).toBe(false);
  });
});

describe("where the clock is", () => {
  it("goes through each board's coming and staying, and stops at the last", () => {
    const at = {
      starts: [0, 1000, 3000],
      times: [0, 1000, 1500],
      holds: [0, 500, 800],
    };
    expect(whereAt(at, 0)).toEqual({ k: 0, p: 1, held: 0 });
    expect(whereAt(at, 250)).toEqual({ k: 1, p: 0.25, held: 0 });
    expect(whereAt(at, 1250)).toEqual({ k: 1, p: 1, held: 0.5 });
    expect(whereAt(at, 2250)).toEqual({ k: 2, p: 0.5, held: 0 });
    expect(whereAt(at, 9999)).toEqual({ k: 2, p: 1, held: 1 });
  });
});
