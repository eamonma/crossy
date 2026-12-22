// What the build leaves out of the definitions (scripts/definitions/leaveOut.ts). The words here
// are made up: this repository holds no readable slur.
import { describe, expect, it } from "vitest";
import { isSlurSense, leaveOut } from "../../../scripts/definitions/leaveOut";
import type { DefinitionSet } from "../../../scripts/definitions/files";

const listed = (word: string): boolean => word === "ZORB" || word === "ZORBS";
const set = (some: Partial<DefinitionSet>): DefinitionSet => ({
  o: {},
  w: {},
  n: {},
  r: {},
  ...some,
});

describe("a sense that is a slur", () => {
  it("is one the dictionary labels a slur", () => {
    expect(isSlurSense(["A person from Zog.", "slur"])).toBe(true);
    expect(isSlurSense(["A person from Zog.", "derogatory"])).toBe(false);
  });

  it("is one its text calls an ethnic slur, or an offensive term for a people", () => {
    for (const text of [
      "(ethnic slur) offensive term for a person from Zog",
      "an offensive term for Roman Catholics",
      "(slang) a derogatory term for a white person",
      "a term for Blacks that is now considered offensive",
    ])
      expect(isSlurSense([text])).toBe(true);
  });

  it("is a labelled insult that only names a people, faith, orientation or disability", () => {
    expect(isSlurSense(["A homosexual man.", "derogatory", "slang"])).toBe(
      true,
    );
    expect(isSlurSense(["An Irish person.", "offensive"])).toBe(true);
    expect(isSlurSense(["A homosexual man."])).toBe(false);
    expect(isSlurSense(["An Irish person."])).toBe(false);
  });

  it("is not a crude word, another insult, or the ordinary use of these words", () => {
    for (const sense of [
      ["A contemptible person.", "derogatory", "vulgar"],
      ["Go away.", "offensive", "vulgar"],
      ["An Irish Republican politician.", "derogatory"],
      ["speak disparagingly of; e.g., make a racial slur"],
      ["(music) a group of notes connected by a slur"],
      ["offensive to the mind"],
      ["pejorative terms for an insane asylum"],
      ["(military) an offensive against an enemy, such as the German army"],
    ])
      expect(isSlurSense(sense)).toBe(false);
  });
});

describe("leaving out", () => {
  it("drops everything about a listed word", () => {
    const { kept, counts } = leaveOut(
      set({
        o: { ZORB: { g: [["zorb", "n", "", [["a ball"]]]] } },
        n: { ZORB: [["Zorb", "a film", "Q1"]] },
        r: { ZORBS: "zorbs" },
      }),
      listed,
    );
    expect(kept).toEqual(set({}));
    expect(counts).toMatchObject({ listed: 2, emptied: 0 });
  });

  it("keeps the ordinary senses of a word, and loses the others", () => {
    const { kept, counts } = leaveOut(
      set({
        w: {
          PLONK: {
            r: "plonk",
            g: [
              ["plonk", "n", "", [["cheap wine"], ["A Zog.", "slur"]]],
              ["plonk", "v", "", [["insult a Zog", "slur"]]],
            ],
          },
        },
      }),
      listed,
    );
    expect(kept.w).toEqual({
      PLONK: { r: "plonk", g: [["plonk", "n", "", [["cheap wine"]]]] },
    });
    expect(counts).toMatchObject({ senses: 2, emptied: 0 });
  });

  it("drops a word with nothing left, and keeps the phrases that hold it, which may be names", () => {
    const { kept, counts } = leaveOut(
      set({
        o: { TREE: { g: [["tree", "n", "", [["a tall plant"]]]] } },
        w: { PLONK: { g: [["plonk", "n", "", [["A Zog.", "slur"]]]] } },
        r: {
          PLONK: "plonk",
          PLONKJONES: "Plonk Jones",
        },
      }),
      listed,
    );
    expect(kept.w).toEqual({});
    expect(kept.o).toHaveProperty("TREE");
    expect(kept.r).toEqual({ PLONKJONES: "Plonk Jones" });
    expect(counts).toMatchObject({ emptied: 1, phrases: 0 });
  });

  it("drops a phrase that holds a listed word, or its plural", () => {
    const { kept, counts } = leaveOut(
      set({ r: { TREEZORB: "tree zorb", TALLTREE: "tall tree" } }),
      listed,
    );
    expect(kept.r).toEqual({ TALLTREE: "tall tree" });
    expect(counts).toMatchObject({ phrases: 1 });
  });

  it("drops a form of a listed word, whatever its sense", () => {
    const { kept } = leaveOut(
      set({ o: { ZORBED: { g: [["zorb", "v", "past of", [["roll"]]]] } } }),
      listed,
    );
    expect(kept.o).toEqual({});
  });

  it("drops an empty reading, which says nothing", () => {
    expect(leaveOut(set({ r: { QXZ: "" } }), listed).kept.r).toEqual({});
  });
});
