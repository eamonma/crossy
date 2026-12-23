// The clue checks. Each gives a code and its facts; warningText.ts words them. None judges whether
// a clue is good.
import { describe, expect, it } from "vitest";
import { buildDefinition } from "../definitions/meaning";
import type { Definition } from "../definitions/types";
import { checkClues, sharedWords, warningId, type ClueWarning } from "./checks";
import type { AnswerRecord, Answers, Clue } from "./model";
import { linkReferences } from "./clueText";
import { clueOf, entriesOf } from "./testGrid";

// 1A STAR, 5A TOES, 6A ODDS, 7A ARMS; the downs are never clued.
const rows = ["STAR", "TOES", "ODDS", "ARMS"];
const define = (...defs: (Definition | null)[]) => {
  const known = new Map(defs.map((d) => [d?.letters, d]));
  return (letters: string) => known.get(letters) ?? null;
};
const plural = buildDefinition("TOES", {
  o: { g: [["toe", "n", "plural of", [["a digit of the foot"]]]] },
});
const record = (clue: Clue, more: Partial<AnswerRecord> = {}) => ({
  clues: [clue],
  ...more,
});
function check(
  clues: Record<string, string | Clue>,
  options: {
    records?: Record<string, Partial<AnswerRecord>>;
    definitions?: (letters: string) => Definition | null;
    lines?: number;
    rows?: string[];
  } = {},
): Record<string, ClueWarning[]> {
  const answers: Record<string, AnswerRecord> = Object.fromEntries(
    Object.entries(clues).map(([letters, clue]) => [
      letters,
      record(
        typeof clue === "string" ? clueOf(clue) : clue,
        options.records?.[letters],
      ),
    ]),
  );
  const entries = entriesOf(options.rows ?? rows, answers as Answers);
  const found = checkClues({
    entries,
    answers,
    definitionOf: options.definitions ?? (() => null),
    printedLines: () => options.lines ?? 1,
  });
  return Object.fromEntries(
    entries
      .map((e, i) => [e.letters ?? "", found[i] ?? []] as const)
      .filter(([, w]) => w.length > 0),
  );
}
const codes = (found: ClueWarning[] | undefined): string[] =>
  (found ?? []).map((w) => w.code);

describe("the clue contains its answer", () => {
  it.each([
    ["Film star", "answer"],
    ["Stars, for one", "form"],
    ["Starring role", "form"],
    ["Superstar", null],
    ["Lead in the cast", null],
  ])("STAR: %s", (text, how) => {
    const found = check({ STAR: text })["STAR"] ?? [];
    expect(found.filter((w) => w.code === "containsAnswer")).toMatchObject(
      how === null ? [] : [{ how }],
    );
  });

  it("finds the headword the entry is a form of", () => {
    const found = check(
      { TOES: "One may stub a toe" },
      { definitions: define(plural) },
    );
    expect(found["TOES"]?.[0]).toMatchObject({
      code: "containsAnswer",
      word: "toe",
      how: "form",
    });
  });

  it("finds a word of the answer as it is written", () => {
    const found = check(
      { HOTDOG: "Dog in a bun" },
      { rows: ["HOTDOG"], records: { HOTDOG: { answer: "hot dog" } } },
    );
    expect(found["HOTDOG"]?.[0]).toMatchObject({ word: "dog", how: "part" });
  });

  it("finds an answer spelled across words", () => {
    const found = check(
      { HOTDOG: "Is it hot, doggone it" },
      { rows: ["HOTDOG"] },
    );
    expect(found["HOTDOG"]?.[0]).toMatchObject({ how: "spelled" });
  });
});

describe("words used twice", () => {
  it("names the other entries with the same clue", () => {
    const found = check({ STAR: "Big name", TOES: "big name!" });
    expect(found["STAR"]).toMatchObject([{ code: "sameClue", entries: [1] }]);
  });

  it("notices one distinctive word in two clues, folding a plural, once each", () => {
    const found = check({ STAR: "Tennis deck", TOES: "Card from two decks" });
    expect(found["STAR"]).toMatchObject([
      { code: "repeatedWord", word: "deck", entries: [1], crosses: false },
    ]);
    expect(codes(found["TOES"])).toEqual(["repeatedWord"]);
  });

  it("says when the other entry crosses this one", () => {
    // 1 Down is STOA.
    const found = check({ STAR: "Greek thing", STOA: "Greek walk" });
    expect(found["STAR"]).toMatchObject([{ word: "greek", crosses: true }]);
  });

  it("lets every clue share the small words", () => {
    expect(
      check({
        STAR: "What it is to be the one",
        TOES: "What it is to be the other",
      }),
    ).toEqual({});
  });

  it("shares its words with the crossing list", () => {
    const answers: Answers = {
      STAR: record(clueOf("Greek thing")),
      STOA: record(clueOf("Greek walk")),
    };
    const entries = entriesOf(rows, answers);
    const down = entries.findIndex((e) => e.letters === "STOA");
    expect([...sharedWords(entries, answers, 0)]).toEqual([[down, "greek"]]);
  });
});

describe("another entry's answer in a clue", () => {
  it("is named, with its entry", () => {
    expect(check({ STAR: "Bookmaker’s odds" })["STAR"]).toMatchObject([
      { code: "namesAnswer", letters: "ODDS", part: false, entry: 2 },
    ]);
  });
});

describe("the answer’s form", () => {
  it("expects a plural clue for a plural", () => {
    const definitions = define(plural);
    expect(
      codes(check({ TOES: "It may be stubbed" }, { definitions })["TOES"]),
    ).toEqual(["notPlural"]);
    expect(check({ TOES: "They tap in boredom" }, { definitions })).toEqual({});
  });

  it("expects a past clue for a past tense", () => {
    const definitions = define(
      buildDefinition("RANG", {
        o: { g: [["ring", "v", "past of", [["sound"]]]] },
      }),
    );
    const grid = { rows: ["RANG"], definitions };
    expect(codes(check({ RANG: "Call on the phone" }, grid)["RANG"])).toEqual([
      "notPast",
    ]);
    expect(check({ RANG: "Called" }, grid)).toEqual({});
  });

  it("does not ask when the word is also something else", () => {
    const definitions = define(
      buildDefinition("LEFT", {
        o: {
          g: [
            ["left", "n", "", [["a side"]]],
            ["leave", "v", "past of", [["go away"]]],
          ],
        },
      }),
    );
    expect(
      check({ LEFT: "Port side" }, { rows: ["LEFT"], definitions }),
    ).toEqual({});
  });

  it("asks an abbreviation for a hint", () => {
    const grid = { rows: ["DEPT"] };
    expect(codes(check({ DEPT: "Company division" }, grid)["DEPT"])).toEqual([
      "abbreviation",
    ]);
    for (const text of [
      "Company division: Abbr.",
      "Company division, for short",
      "Div. of a company",
    ])
      expect(check({ DEPT: text }, grid)).toEqual({});
  });
});

describe("references", () => {
  const entries = entriesOf(rows);
  const linked = (text: string): Clue =>
    clueOf(linkReferences([{ t: text }], entries, []));

  it("says when one goes nowhere", () => {
    expect(check({ STAR: "See 71-Across" })["STAR"]).toMatchObject([
      { code: "referenceMissing", number: 71, dir: "across" },
    ]);
    const gone = clueOf([
      { t: "See " },
      { ref: { dir: "down", row: 9, col: 9 } },
    ]);
    expect(codes(check({ STAR: gone })["STAR"])).toEqual(["referenceGone"]);
  });

  it("says when one points at its own entry, or at an answer that changed", () => {
    expect(codes(check({ STAR: linked("See 1-Across") })["STAR"])).toEqual([
      "referenceSelf",
    ]);
    const stale = check(
      { STAR: linked("See 5-Across") },
      { rows: ["STAR", "TOED", "ODDS", "ARMS"] },
    );
    expect(stale["STAR"]).toMatchObject([
      { code: "referenceChanged", entry: 1, was: "TOES" },
    ]);
    expect(check({ STAR: linked("See 5-Across") })).toEqual({});
  });
});

/** Clues as they are typed: a name in one is a reference to its entry. */
const typed = (
  clues: Record<string, string>,
  records: Record<string, Partial<AnswerRecord>> = {},
  definitions?: (letters: string) => Definition | null,
) =>
  check(
    Object.fromEntries(
      Object.entries(clues).map(([letters, text]) => [
        letters,
        clueOf(linkReferences([{ t: text }], entriesOf(rows), [])),
      ]),
    ),
    { records, ...(definitions && { definitions }) },
  );

describe("an answer in more than one entry", () => {
  const WITH = "With 5- and 6-Across, a long answer";
  it("has nothing wrong with it when every part says See", () => {
    expect(
      typed(
        { STAR: WITH, TOES: "See 1-Across", ODDS: "See 1-Across" },
        {},
        define(plural),
      ),
    ).toEqual({});
  });
  it("says so where a clue says See and the clue there does not say this entry", () => {
    expect(
      typed({
        STAR: "With 5-Across, a pair",
        TOES: "See 1-Across",
        ODDS: "See 1-Across",
      }),
    ).toEqual({ ODDS: [{ code: "seeUnanswered", entry: 0 }] });
    // Nor is a clue for the whole answer about the part of it that is here.
    expect(
      typed({ TOES: "With 6-Across, a long answer" }, {}, define(plural)),
    ).toEqual({});
    // With no clue there yet, that is what is missing.
    expect(typed({ TOES: "See 1-Across" })).toEqual({});
  });
});

describe("the starred clues", () => {
  const revealer = "What the starred clues have";
  const theme = {
    STAR: { themeEntry: true },
    TOES: { themeEntry: true },
  } as const;
  it("says how many theme clues have no star", () => {
    expect(
      typed({ STAR: "*Lead", TOES: "Digits", ARMS: revealer }, theme),
    ).toEqual({
      ARMS: [{ code: "starsMissing", count: 1, none: false }],
    });
    expect(
      typed({ STAR: "*Lead", TOES: "*Digits", ARMS: revealer }, theme),
    ).toEqual({});
  });
  it("says when no clue has one, and nothing where stars were put by hand alone", () => {
    expect(typed({ ARMS: revealer })).toEqual({
      ARMS: [{ code: "starsMissing", count: 0, none: true }],
    });
    expect(typed({ ODDS: "*Chances", ARMS: revealer })).toEqual({});
  });
});

describe("how clues are written", () => {
  it("leaves off the last period, but not an abbreviation’s", () => {
    expect(codes(check({ STAR: "Lead in the cast." })["STAR"])).toEqual([
      "endsWithPeriod",
    ]);
    for (const text of ["Lead, e.g.", "Cast leader…", "Lead: Abbr."])
      expect(check({ STAR: text })).toEqual({});
  });
  it("starts with a capital", () => {
    expect(codes(check({ STAR: "lead in the cast" })["STAR"])).toEqual([
      "startsLowerCase",
    ]);
    expect(check({ STAR: "“Lead” in the cast" })).toEqual({});
  });
  it("says when a clue is long in print", () => {
    expect(check({ STAR: "Lead" }, { lines: 5 })["STAR"]).toMatchObject([
      { code: "long", lines: 5 },
    ]);
  });
});

describe("theme clues that do not match", () => {
  const theme = { themeEntry: true as const };
  const records = { STAR: theme, TOES: theme, ODDS: theme };
  it("points at the one without a question mark, and at the only one with it", () => {
    const most = check(
      { STAR: "One?", TOES: "Two?", ODDS: "Three" },
      { records },
    );
    expect(most["ODDS"]).toMatchObject([{ code: "themeMark", missing: true }]);
    const only = check(
      { STAR: "One?", TOES: "Two", ODDS: "Three" },
      { records },
    );
    expect(only["STAR"]).toMatchObject([{ code: "themeMark", missing: false }]);
  });
});

describe("a clue close to the dictionary", () => {
  const tarot = buildDefinition("TAROT", {
    o: {
      g: [
        [
          "tarot",
          "n",
          "",
          [
            [
              "any of a set of (usually 78) cards that include 22 cards representing virtues and vices",
            ],
          ],
        ],
      ],
    },
  });
  const grid = { rows: ["TAROT"], definitions: define(tarot) };
  it("says how much of it is the definition’s", () => {
    expect(
      check({ TAROT: "Cards representing virtues and vices" }, grid)["TAROT"],
    ).toMatchObject([
      {
        code: "copiesDefinition",
        count: 5,
        words: "cards representing virtues and vices",
        source: "wordnet",
      },
    ]);
    expect(
      check({ TAROT: "Virtues and representing cards" }, grid)["TAROT"],
    ).toMatchObject([{ code: "copiesDefinition", count: null }]);
  });
  it("lets an ordinary clue be", () => {
    expect(check({ TAROT: "Deck with a Tower card" }, grid)).toEqual({});
    expect(check({ TAROT: "One of a set" }, grid)).toEqual({});
  });
});

describe("ignoring a warning", () => {
  it("lasts while the warning is about the same thing", () => {
    const clue = clueOf("Tennis deck");
    const before = check({ STAR: clue, TOES: "Card deck" })["STAR"]!;
    const ignored = { ...clue, ignoredWarnings: before.map(warningId) };
    expect(check({ STAR: ignored, TOES: "Card deck" })["STAR"]).toBeUndefined();
    expect(
      codes(check({ STAR: ignored, TOES: "Tennis shoe" })["STAR"]),
    ).toEqual(["repeatedWord"]);
  });
});

describe("which clue is checked", () => {
  it("is the one in the field while the maker edits it", () => {
    const shown = clueOf("Lead in the cast");
    const other = clueOf("lead");
    const answers = { STAR: { clues: [shown, other], final: shown.id } };
    const found = checkClues({
      entries: entriesOf(rows, answers),
      answers,
      definitionOf: () => null,
      printedLines: () => 1,
      editing: { letters: "STAR", clueId: other.id },
    });
    expect(codes(found[0])).toEqual(["startsLowerCase"]);
  });
});
