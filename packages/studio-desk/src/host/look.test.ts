// A dressed puzzle in the program an app runs: an app has no Look step, and loses nothing of a look.
import { describe, expect, it } from "vitest";
import { Looks } from "@crossy/studio";
import type { StudioDocument } from "@crossy/protocol/studio";
import { drawn } from "../testing";
import { createDeskProgram } from "./desk";
import { write } from "./json";

const desk = () =>
  createDeskProgram({
    tell: () => {},
    now: () => 0,
    elapsed: () => 0,
    newId: () => "id",
    newSeed: () => 1,
  });
const saved = (program: ReturnType<typeof desk>): StudioDocument =>
  JSON.parse(program.document()) as StudioDocument;

describe("a dressed puzzle on an app's desk", () => {
  const look = Looks.putOn(
    Looks.dress(undefined, "current"),
    1,
    { id: "petals", drawn: "squares" },
    { "open/0/0": "#ffc9a3", "open/0/1": "#ffc9a3" },
  );
  it("INV-S15: keeps its look while it is typed in, and undo is as it was", () => {
    const program = desk();
    const document = { ...drawn(["CAT", "O.E", "..."]), look };
    program.open(write({ id: "p", document }));
    program.press(write({ do: "key", key: "B" }));
    expect(saved(program).look).toEqual(look);
    program.press(write({ do: "command", id: "history.undo" }));
    expect(saved(program)).toEqual(document);
  });

  it("says in Review what stops it, in words of its own", () => {
    const program = desk();
    const ends = Looks.setOn(look, 1, { "board/lit": { line: "ZOO" } });
    const document = { ...drawn(["CAT", "ORE", "WET"]), look: ends };
    program.open(write({ id: "p", document }));
    const { review } = JSON.parse(
      program.read(write({ parts: ["review"] })),
    ) as { review: unknown };
    expect(JSON.stringify(review)).toContain("ZOO can’t light up at the end.");
    expect(JSON.stringify(review)).toContain("enough Z and O");
  });
});
