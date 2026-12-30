// Stars on theme clues, held to what a solver's board makes of them (ui/clueRefs.ts, D26).
import {
  isStarred,
  linkReferences,
  namesStarred,
  starsIn,
  withStar,
} from "@crossy/clues";
import { compile } from "@crossy/studio";
import { describe, expect, it } from "vitest";
import type { Clue } from "../../domain/types";
import {
  isStarredClue,
  referencedKeys,
  referencesStarredClues,
} from "../../ui/clueRefs";
import { drawn, fakeStudio, newIds } from "../contracts/fakes";
import { setStars } from "@crossy/studio-desk";

const ROWS = ["STAR", "TOES", "ODDS", "ARMS"];
function open(clues: Record<string, string>) {
  const studio = fakeStudio(drawn(ROWS));
  Object.entries(clues).forEach(([letters, text], i) =>
    studio.run({
      type: "addClue",
      letters,
      clue: {
        id: `c${i}`,
        parts: linkReferences([{ t: text }], studio.read().view.entries, []),
        source: "maker",
      },
    }),
  );
  for (const answer of ["STAR", "TOES", "ODDS", "ARMS"])
    studio.run({ type: "addThemeEntry", answer });
  studio.run({
    type: "setAnswer",
    letters: "ARMS",
    fields: { revealer: true },
  });
  const says = (): Record<string, string> =>
    Object.fromEntries(
      studio
        .read()
        .view.entries.flatMap((e) =>
          e.clue ? [[e.letters!, e.clue.text]] : [],
        ),
    );
  return { studio, says };
}

describe("a star", () => {
  it("goes at the very start, whatever the clue starts with, and comes off whole", () => {
    const film = [{ t: "Alien", s: ["i" as const] }, { t: " part" }];
    const starred = withStar(film, true);
    expect(starred).toEqual([{ t: "*" }, ...film]);
    expect(isStarred(starred)).toBe(true);
    expect(withStar(starred, true)).toEqual(starred);
    expect(withStar(starred, false)).toEqual(film);
    expect(withStar([{ t: " * By hand" }], false)).toEqual([{ t: "By hand" }]);
    expect(isStarred([{ t: "Star * inside" }])).toBe(false);
  });

  it("is what a revealer speaks of, and an actor is not", () => {
    expect(namesStarred([{ t: "Hint to the starred clues" }])).toBe(true);
    expect(namesStarred([{ t: "Starred in a film" }])).toBe(false);
  });
});

describe("a star and the words for one", () => {
  it.each([
    "*Night light",
    "  * Night light",
    "Night * light",
    "\u00a0*Night light",
    "Hint to the starred clues",
    "What each starred-clue has",
    "ASTERISKED ANSWERS, together",
    "The starred entry",
    "The starred entries",
    "Starred squares",
    "Starred in a film",
    "A starred review of clues",
    "Unstarred clues",
    "",
  ])("mean to the Studio what they mean to a solver's board: %j", (text) => {
    expect(isStarred([{ t: text }])).toBe(
      isStarredClue({ number: 1, direction: "across", text, cells: [] }),
    );
    expect(namesStarred([{ t: text }])).toBe(referencesStarredClues(text));
  });
});

describe("the theme clues", () => {
  const CLUES = {
    STAR: "Night light",
    TOES: "*Digits",
    ODDS: "Chances",
    ARMS: "What the starred clues have",
    STOA: "Greek porch",
  };
  it("are starred in one step, the revealer not among them, and light for a solver", () => {
    const { studio, says } = open(CLUES);
    const before = says();
    setStars(studio, true, newIds());
    expect(says()).toEqual({
      ...before,
      STAR: "*Night light",
      ODDS: "*Chances",
    });
    studio.undo();
    expect(says()).toEqual(before);
    studio.redo();

    studio.run({ type: "setMeta", meta: { title: "Stars" } });
    for (const { letters, clue } of studio.read().view.entries)
      if (clue === null)
        studio.run({
          type: "addClue",
          letters: letters!,
          clue: { id: letters!, parts: [{ t: "Plain" }], source: "maker" },
        });
    const { across, down } = compile(studio.read().document).puzzle.clues;
    const asSolved = (
      direction: Clue["direction"],
      clues: typeof across,
    ): Clue[] =>
      clues.map(({ number, text, cellIndices: cells }) => ({
        number,
        direction,
        text,
        cells: [...cells],
      }));
    const lists = [asSolved("across", across), asSolved("down", down)] as const;
    const revealer = lists[0].find((c) => c.text?.includes("starred"))!;
    expect(referencedKeys(revealer, ...lists)).toEqual(
      new Set(["across-1", "across-5", "across-6"]),
    );
  });

  it("lose every star in one step, one typed by hand on any clue too", () => {
    const { studio, says } = open({ ...CLUES, STOA: "*Greek porch" });
    setStars(studio, true, newIds());
    setStars(studio, false, newIds());
    expect(Object.values(says()).filter((t) => t.startsWith("*"))).toEqual([]);
    expect(says()["STOA"]).toBe("Greek porch");
    studio.undo();
    expect(says()["STOA"]).toBe("*Greek porch");
  });

  it("leaves out the part of an answer that only says See", () => {
    const { studio } = open({ ...CLUES, ODDS: "See 1-Across" });
    const { view, document } = studio.read();
    expect(
      starsIn(view.entries, document.answers).without.map((w) => w.letters),
    ).toEqual(["STAR"]);
  });
});
