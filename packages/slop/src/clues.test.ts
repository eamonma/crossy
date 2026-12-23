import { beforeAll, describe, expect, it } from "vitest";
import {
  codeFaults,
  givenAway,
  readChoices,
  readFaults,
  splitForWriters,
  tidyClue,
} from "./clues";
import { define, testBoard } from "./testBoard";
import type { Board, Choice } from "./work";

let board: Board;
beforeAll(async () => {
  board = await testBoard();
});
const id = (letters: string): string =>
  board.entries.find((e) => e.letters === letters)!.id;
const choice = (letters: string, text: string, rank = 0): Choice => ({
  key: `${id(letters)}.${rank}`,
  id: id(letters),
  text,
  rank,
  faults: null,
  doubts: 0,
  got: null,
});

describe("a clue as it is printed", () => {
  it("starts with a capital and has no full stop, unless a short form needs one", () => {
    expect(tidyClue("  place  for hay. ")).toBe("Place for hay");
    expect(tidyClue("Org. with a pound sign: Abbr.")).toBe(
      "Org. with a pound sign: Abbr.",
    );
    expect(tidyClue('"Well, well..."')).toBe('"Well, well..."');
    expect(tidyClue("And then...")).toBe("And then...");
  });
  it("has double quotation marks round what is said, and leaves an apostrophe alone", () => {
    expect(tidyClue("'Gross!'")).toBe('"Gross!"');
    expect(tidyClue("Bugs Bunny's 'What's up' addressee")).toBe(
      `Bugs Bunny's "What's up" addressee`,
    );
    expect(tidyClue("Rock 'n' roll legend of the '50s")).toBe(
      "Rock 'n' roll legend of the '50s",
    );
    expect(tidyClue(`"Don't" or 'won't'`)).toBe(`"Don't" or 'won't'`);
  });
  it("has one length of blank", () => {
    expect(tidyClue("____ door (never shut)")).toBe("___ door (never shut)");
    expect(tidyClue("Red _ (paint)")).toBe("Red ___ (paint)");
  });
});

describe("reading the clues a writer offers", () => {
  it("takes a list or one, drops what repeats, and numbers after the ones there are", () => {
    const reply = {
      [id("BARN")]: ["Hay's home", "Hay's home", "Red building"],
      [id("GOAT")]: "It eats anything",
      Z9: ["x"],
    };
    const got = readChoices(reply, board, [choice("BARN", "Old one", 2)]);
    expect(got.map(({ key, text }) => [key, text])).toEqual([
      [`${id("BARN")}.3`, "Hay's home"],
      [`${id("BARN")}.4`, "Red building"],
      [`${id("GOAT")}.0`, "It eats anything"],
    ]);
  });
  it("is nothing for no reply", () => {
    expect(readChoices(null, board, [])).toEqual([]);
  });
});

describe("a word of the clue inside its answer", () => {
  it.each([
    ["BELIE", "Give the lie to", "LIE"],
    ["BELIE", "Lies about", "LIE"],
    ["AFAR", "Far away", "FAR"],
    ["DIPOLE", "Two-pole magnet", "POLE"],
    ["NAMEDROP", "Drop names", "DROP"],
    ["RENEW", "Make new again", "NEW"],
    ["REDO", "Do again", "DO"],
    ["FORGO", "Go without", "GO"],
    ["WHEREVER", "Where you like", "WHERE"],
  ])("%s: %s", (letters, text, word) => {
    expect(givenAway(letters, text)).toBe(word);
  });
  it.each([
    ["BELIE", "Show to be false"],
    ["FATHER", "He walks her down the aisle"],
    ["GOLD", "Old prospector's find"],
    ["PHONE", "One is ringing"],
    ["ESSAY", "Homework, say"],
    ["AVOCADO", "Do not store in the fridge"],
    ["CAT", "Cat"],
  ])("nothing in %s: %s", (letters, text) => {
    expect(givenAway(letters, text)).toBeNull();
  });
});

describe("what code finds wrong with a clue", () => {
  const faults = async (letters: string, text: string) => {
    const [one] = await codeFaults(board, [choice(letters, text)], define);
    return one!;
  };
  it("the answer, a part of it, or a form of it in its own clue", async () => {
    expect(
      (await faults("HERBALTEA", "Tea with mint, say")).faults,
    ).not.toEqual([]);
    expect((await faults("BANG", "Banged, but once")).faults).not.toEqual([]);
    expect(
      (await faults("SCARECROW", "It gives a scare to birds")).faults,
    ).not.toEqual([]);
  });
  it("another answer on the board, if it is long enough to matter", async () => {
    expect(
      (await faults("GOAT", "Barn animal with a beard")).faults,
    ).not.toEqual([]);
  });
  it("a clue that points at another one, or tells how many letters", async () => {
    expect((await faults("GOAT", "See 3-Down")).faults).not.toEqual([]);
    expect((await faults("GOAT", "Bearded animal (4)")).faults).not.toEqual([]);
  });
  it("nothing in a plain good one", async () => {
    expect(await faults("GOAT", "Animal that eats the laundry")).toEqual({
      faults: [],
      doubts: 0,
    });
  });
  it("two choices for one entry are not each other's repeats", async () => {
    const found = await codeFaults(
      board,
      [choice("GOAT", "Bearded animal"), choice("GOAT", "Bearded beast", 1)],
      define,
    );
    expect(found.map((f) => f.faults)).toEqual([[], []]);
  });
});

describe("what the checker who sees the answers marks", () => {
  it("is read by key, and a mark nobody knows is still a mark", () => {
    const got = readFaults(
      {
        "1A.0": { p: "wrong", n: "not a bird" },
        "1A.1": { p: null },
        "2D.0": "mean",
      },
      ["1A.0", "1A.1", "2D.0", "3D.0"],
    );
    expect(got).toEqual({ "1A.0": "wrong: not a bird", "2D.0": "mean" });
  });
});

describe("three writers", () => {
  it("each get a third of the board that hangs together, and every entry once", () => {
    const thirds = splitForWriters(board, 3);
    expect(thirds).toHaveLength(3);
    expect(thirds.flat().sort()).toEqual(board.entries.map((e) => e.id).sort());
    for (const third of thirds) expect(third.length).toBe(10);
  });
});
