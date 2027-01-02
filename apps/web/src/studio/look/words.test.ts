// What is said of a change, and of how a board differs from the one before.
import { describe, expect, it } from "vitest";
import { Looks } from "@crossy/studio";
import type { Look } from "@crossy/protocol/studio";
import { drawn } from "../contracts/fakes";
import {
  differencesOf,
  lettersDifferences,
  sayDifferences,
} from "./differences";
import { boardName, sayStep, shorterSteps, stepName } from "./words";

const { grid } = drawn(["CAT", "O#E", "TEN"]);
const river = Looks.dress(undefined, "current");
const box = Looks.dress(undefined, "window-box");
const thing = (look: Look, id: string) =>
  look.things.find((one) => one.id === id)!;

describe("between two boards", () => {
  it("says what happens, in the order it does", () => {
    expect(sayStep(river, 1, grid)).toBe("Current floods");
    expect(sayStep(Looks.recolor(river, 1, "red"), 1, grid)).toBe(
      "Current floods in red",
    );
    expect(sayStep(box, 1, grid)).toBe("Bee flies in, Flowers open");
    const lit = Looks.setOn(box, 1, { "board/lit": { line: "TEN" } });
    expect(sayStep(lit, 1, grid)).toBe("Bee flies in, Flowers open");
    const ends = Looks.setOn(river, 1, { "board/lit": { line: "TEN" } });
    expect(sayStep(ends, 1, grid)).toBe("Current floods, letters light up");
    expect(sayStep(Looks.BARE, 1, grid)).toBe("No change");
  });
  it("has fewer words for less room, and never cuts one", () => {
    expect(shorterSteps(Looks.recolor(river, 1, "red"), 1, grid)).toEqual([
      "Current floods in red",
      "Current floods",
      "1 change",
    ]);
  });
  it("calls what the maker named by that name", () => {
    expect(
      sayStep(Looks.nameThing(river, "river", "The Thames"), 1, grid),
    ).toBe("The Thames floods");
  });
});

describe("the boards", () => {
  it("are named by what they are, and the ones between by their place", () => {
    const three = Looks.copyBoard(river, 0, "m");
    expect([0, 1, 2].map((k) => boardName(three, k))).toEqual([
      "While solving",
      "Board 2",
      "Solved",
    ]);
    expect(stepName(three, 2)).toBe("Board 2 to Solved");
  });
});

describe("a board beside the one before", () => {
  it("says each thing that differs, and how to have it the same", () => {
    const look = Looks.setOn(Looks.recolor(river, 1, "red"), 1, {
      "river/strength": 0.5,
    });
    const all = differencesOf(look, 1, thing(look, "river"), grid);
    expect(all.map(({ word }) => word)).toEqual(["Red", "Flooded", "Fainter"]);
    expect(sayDifferences(all)).toBe("Red, flooded, fainter");
    expect(all[0]!.same).toBe("Same colour as While solving");
    const same = all.reduce((now, one) => one.undo(now), look);
    expect(differencesOf(same, 1, thing(same, "river"), grid)).toEqual([]);
  });
  it("counts colored squares, and says where something was put", () => {
    const paint = { id: "p", drawn: "squares" };
    let look = Looks.putOn(Looks.BARE, 0, paint, { "open/0/0": "#ffc9a3" });
    look = Looks.setOn(look, 1, {
      "p/open/0/0": null,
      "p/open/0/1": "#ffc9a3",
      "p/black/1/1": "#ffc9a3",
    });
    const [squares] = differencesOf(look, 1, paint, grid);
    expect(squares!.word).toBe("3 squares");
    expect(squares!.undo(look).boards[1]!.own).toEqual({});
    const moved = Looks.setOn(box, 1, {
      "flowers/frame": {
        ...Looks.drawOn({ drawn: "flowers" }, grid)!.frame,
        x: 1,
      },
    });
    expect(
      differencesOf(moved, 1, thing(moved, "flowers"), grid).map(
        ({ word }) => word,
      ),
    ).toEqual(["Open", "Moved"]);
  });
  it("says what became of the letters", () => {
    const look = Looks.setOn(river, 1, {
      "board/lit": { line: "TEN" },
      "board/hidden": true,
    });
    expect(lettersDifferences(look, 1).map(({ word }) => word)).toEqual([
      "Lit",
      "Hidden",
    ]);
    expect(lettersDifferences(look, 0)).toEqual([]);
  });
});
