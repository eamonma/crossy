// What a definition says, before any words or network: how a file's record becomes a Definition,
// which senses come first, and what an entry that is a form of another word is a form of.
import { describe, expect, it } from "vitest";
import {
  buildDefinition,
  formOf,
  senses,
  spell,
  wordsOf,
  type GroupRecord,
} from "./meaning";

const g = (
  head: string,
  kind: string,
  form: string,
  ...glosses: (string | [string, ...string[]])[]
): GroupRecord => [
  head,
  kind,
  form,
  glosses.map((x) => (typeof x === "string" ? [x] : x)),
];
const must = <T>(value: T | null): T => {
  if (value === null) throw new Error("expected a definition");
  return value;
};

const moor = must(
  buildDefinition("MOOR", {
    o: {
      g: [
        g("moor", "n", "", "open land"),
        g("moor", "v", "", "secure a boat", "come into dock"),
        g("Moor", "n", "", "one of a people"),
      ],
    },
  }),
);

describe("the letters a written form spells", () => {
  it.each([
    ["ice cream", "ICECREAM"],
    ["it’s", "ITS"],
    ["café", "CAFE"],
    ["Catch-22", "CATCH22"],
    ["straße", "STRASSE"],
    ["¿?", ""],
  ])("INV-S14: %s spells %s, with ASCII casing only (INV-1)", (text, letters) =>
    expect(spell(text)).toBe(letters),
  );

  it("splits a written form into the letters of its words", () => {
    expect(wordsOf("ice cream")).toEqual(["ICE", "CREAM"]);
    expect(wordsOf("early-bird")).toEqual(["EARLY", "BIRD"]);
    expect(wordsOf("isn’t")).toEqual(["ISNT"]);
  });
});

describe("the order of senses", () => {
  it("gives one from each kind of word before a second from any", () => {
    expect(senses(moor).map((s) => s.text)).toEqual([
      "open land",
      "secure a boat",
      "one of a people",
      "come into dock",
    ]);
  });

  it("names the headword only where a capital sets it apart", () => {
    expect(senses(moor).map((s) => s.headword)).toEqual([
      null,
      null,
      "Moor",
      null,
    ]);
  });

  it("puts a small word the first source lacks before a guess at its form", () => {
    const his = must(
      buildDefinition("HIS", {
        o: { g: [g("hi", "n", "plural of", "a greeting")] },
        w: { g: [g("his", "o", "", "belonging to him")] },
      }),
    );
    expect(senses(his)[0]?.text).toBe("belonging to him");
    expect(formOf(his)).toBeNull();
  });

  it("puts a name after the dictionary", () => {
    const paris = must(
      buildDefinition("PARIS", {
        n: [["Paris", "capital city of France", "Q90"]],
      }),
    );
    expect(paris.found).toBe(true);
    expect(senses(paris)).toMatchObject([
      { kind: "name", text: "capital city of France", source: "wikidata" },
    ]);
  });
});

describe("forms of a word", () => {
  it("says what an entry is a form of", () => {
    const rang = must(
      buildDefinition("RANG", {
        o: { g: [g("ring", "v", "past of", "sound")] },
      }),
    );
    expect(formOf(rang)).toEqual({
      form: "past",
      headword: "ring",
      also: null,
    });
    expect(formOf(moor)).toBeNull();
  });

  it("says when it is a second form too", () => {
    const toes = must(
      buildDefinition("TOES", {
        o: {
          g: [
            g("toe", "n", "plural of", "digit"),
            g("toe", "v", "-s form of", "walk"),
          ],
        },
      }),
    );
    expect(formOf(toes)).toEqual({
      form: "plural",
      headword: "toe",
      also: { form: "verbS", headword: "toe" },
    });
  });
});

describe("how an entry is written", () => {
  it("takes the spaces from the dictionary", () => {
    const m = must(
      buildDefinition("ASONE", {
        o: { r: "as one", g: [g("as one", "p", "", "in unison")] },
      }),
    );
    expect(m.reading).toEqual({ text: "as one", from: "dictionary" });
  });

  it("takes them from a name", () => {
    const m = must(
      buildDefinition("THEOFFICE", {
        n: [["The Office", "television series", "Q1"]],
      }),
    );
    expect(m.reading).toEqual({ text: "The Office", from: "dictionary" });
  });

  it("marks a guess as a guess", () => {
    const m = must(buildDefinition("LOSTPOWER", { r: "lost power" }));
    expect(m.reading).toEqual({ text: "lost power", from: "guess" });
    expect(m.found).toBe(false);
  });

  it("INV-S14: drops a reading that does not spell the entry", () => {
    expect(buildDefinition("BADSPLIT", { r: "bads plit x" })).toBeNull();
  });

  it("is nothing when no source knows the letters", () => {
    expect(buildDefinition("CONTAGES", {})).toBeNull();
  });
});

describe("a word to be careful with", () => {
  it("is marked when every sense carries a warning", () => {
    const m = must(
      buildDefinition("X", {
        w: { g: [g("x", "n", "", ["bad word", "offensive"])] },
      }),
    );
    expect(m.caution).toBe("offensive");
  });

  it("is not marked when one sense is plain", () => {
    const m = must(
      buildDefinition("X", {
        w: { g: [g("x", "n", "", ["bad word", "offensive"], "a tool")] },
      }),
    );
    expect(m.caution).toBeNull();
  });
});
