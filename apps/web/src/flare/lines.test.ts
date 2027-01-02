// What the flare says, from the copy catalog (copy/room.yaml room.flare, copy/solve.yaml
// solve.clueTag and solve.clueName): design/solve/FLARE.md F5, F11, F12, F14, F15, F18.
import { describe, expect, it } from "vitest";
import { Copy } from "@crossy/copy/web";
import { fixturePuzzle } from "./fixture";
import {
  announceLine,
  callerNames,
  hereLine,
  sentLine,
  wordTag,
} from "./lines";
import { joinList } from "../ui/listJoin";
import type { FlareShown } from "./model";

const puzzle = fixturePuzzle();
const word = puzzle.acrossClues.find((c) => c.number === 4)!;

function shown(names: (string | null)[]): FlareShown {
  return {
    key: 1,
    clue: word,
    callers: names.map((name, i) => ({
      userId: `u${i}`,
      name,
      color: "#6F66D4",
      avatarUrl: null,
      cell: 7 + i,
    })),
    until: 5000,
    went: null,
  };
}

/** As the line has it (SaidOfClue.tsx). */
const here = (names: (string | null)[]): string => {
  const by = callerNames(shown(names));
  return hereLine(joinList(by), by.length);
};

describe("F11 the line says who and where", () => {
  it("F11: one caller is here", () => {
    expect(here(["Mara"])).toBe("Mara is here");
  });

  it("F14: a joined flare names everyone calling it, joined by common.list", () => {
    expect(here(["Mara", "Jun"])).toBe("Mara and Jun are here");
    expect(here(["Mara", "Jun", "Ivo"])).toBe("Mara, Jun, and Ivo are here");
  });

  it("F15: a sender with no known name is common.someone", () => {
    expect(callerNames(shown([null]))).toEqual([Copy.common.someone]);
    expect(here([null])).toBe(`${Copy.common.someone} is here`);
  });

  it("F11: the clue's short label is solve.clueTag", () => {
    expect(wordTag(word)).toBe(
      Copy.solve.clueTag({ number: 4, direction: "across" }),
    );
  });
});

describe("F18 spoken", () => {
  it("F18: room.flare.announce names the callers, the clue's spoken name and its text", () => {
    expect(announceLine(shown(["Mara"]))).toBe(
      "Mara is here, on 4 Across: Harbor sight at dawn",
    );
    expect(announceLine(shown(["Mara", "Jun"]))).toBe(
      "Mara and Jun are here, on 4 Across: Harbor sight at dawn",
    );
  });
});

describe("F5 the sender's quiet line", () => {
  it("F5: room.flare.sent names the word by its spoken name", () => {
    expect(sentLine(word)).toBe("Called the room to 4 Across");
  });
});
