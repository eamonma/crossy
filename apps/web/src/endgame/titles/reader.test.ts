// The titles' words on the web (design/post-game/ENDGAME.md section 5.9, section 7.2 `titles`).
// The server chooses each title's name and line as a key and typed values; this device decodes
// them, looks each key up under `endgame.title.` and formats the values. These hold the lookup
// table to the contract (vectors/endgame/titles/keys.json), every stored title to words
// (lines.json), the prose times (durations.json), and the rule that a title this build cannot
// say whole is dropped: an unknown key, value type or argument, or a missing one.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  TITLE_KEYS,
  closingLine,
  durationParts,
  durationProse,
  readTitles,
  sayLine,
  sayTitles,
} from "./reader";
import type { WireTitle } from "./reader";

const here = dirname(fileURLToPath(import.meta.url));
const vector = <T>(name: string): T =>
  JSON.parse(
    readFileSync(
      resolve(here, "../../../../../vectors/endgame/titles", name),
      "utf8",
    ),
  ) as T;

const sprinter = (over: Partial<WireTitle> = {}): WireTitle => ({
  kind: "sprinter",
  userIds: ["u1"],
  atSeconds: 16,
  cells: [0, 1, 2],
  name: { key: "sprinter.name", args: {} },
  line: {
    key: "sprinter.line",
    args: {
      count: { count: 14 },
      amount: { numeral: 14 },
      span: { duration: 28.4 },
    },
  },
  ...over,
});

describe("the lookup table is the contract's", () => {
  const keys = vector<{
    prefix: string;
    keys: { key: string; args: Record<string, string> }[];
  }>("keys.json");

  it("knows every key of keys.json, with its argument names and types", () => {
    expect(keys.prefix).toBe("endgame.title");
    for (const { key, args } of keys.keys)
      expect(TITLE_KEYS[key], key).toEqual(args);
  });

  it("knows no key the vector lacks", () => {
    expect(Object.keys(TITLE_KEYS).sort()).toEqual(
      keys.keys.map((k) => k.key).sort(),
    );
  });
});

describe("every stored title the server can send is said (lines.json)", () => {
  const cases =
    vector<{ name: string; then: { reveal: unknown[] } }[]>("lines.json");

  it.each(cases)("$name", ({ then }) => {
    const wire = readTitles({ titles: then });
    expect(wire).toHaveLength(then.reveal.length);
    const said = sayTitles(wire);
    expect(said).toHaveLength(then.reveal.length);
    for (const t of said) {
      expect(t.name).not.toBe("");
      expect(t.line).not.toBe("");
      expect(`${t.name} ${t.line}`).not.toMatch(/undefined|NaN|\{|\}/);
    }
  });

  it("says the catalog's words, numbers under ten as words and times in prose", () => {
    const [said] = sayTitles([sprinter()]);
    expect(said?.name).toBe("The sprinter");
    expect(said?.line).toBe("For rattling off 14 squares in 28 seconds.");
    const [six] = sayTitles([
      sprinter({
        line: {
          key: "proofreader.line",
          args: { count: { count: 6 }, amount: { numeral: 6 } },
        },
      }),
    ]);
    expect(six?.line).toBe("For fixing six of our wrong letters in one pass.");
  });

  it("a time on the solve clock reads as a moment: four minutes in", () => {
    expect(
      sayLine({
        key: "veto.line",
        args: { time: { time: 240 } },
      }),
    ).toContain("four minutes in");
  });
});

describe("durations read in rounded prose (durations.json)", () => {
  const { cases } = vector<{
    cases: { seconds: number; unit: string; amount: number }[];
  }>("durations.json");

  it.each(cases)("$seconds s is $amount $unit", ({ seconds, unit, amount }) => {
    expect(durationParts(seconds)).toEqual({ unit, amount });
  });

  it("says them in the catalog's words", () => {
    expect(durationProse(0.4)).toBe("under a second");
    expect(durationProse(1)).toBe("one second");
    expect(durationProse(60)).toBe("one minute");
    expect(durationProse(1115)).toBe("19 minutes");
    expect(durationProse(5400)).toBe("two hours");
    expect(durationProse(216000)).toBe("three days");
  });
});

describe("a title is read as sent, or dropped whole", () => {
  it("reads the picks body's titles in the order sent", () => {
    const a = sprinter();
    const b = sprinter({ kind: "jinx", userIds: ["u1", "u2"] });
    expect(readTitles({ picks: [], titles: { reveal: [a, b] } })).toEqual([
      a,
      b,
    ]);
  });

  it("a body without titles, an old room, has none", () => {
    expect(readTitles({ pickerVersion: 3, picks: [] })).toEqual([]);
    expect(readTitles(null)).toEqual([]);
    expect(readTitles({ titles: { reveal: "x" } })).toEqual([]);
    expect(readTitles({ titles: [] })).toEqual([]);
  });

  it("a title not of the contract's shape is dropped and the rest stand", () => {
    const bad = { ...sprinter(), cells: "0" };
    const noName = { ...sprinter(), name: null };
    const negative = { ...sprinter(), atSeconds: -1 };
    expect(
      readTitles({ titles: { reveal: [bad, sprinter(), noName, negative] } }),
    ).toEqual([sprinter()]);
  });

  it("an unknown key drops the title", () => {
    expect(
      sayTitles([sprinter({ name: { key: "nobody.name", args: {} } })]),
    ).toEqual([]);
    expect(
      sayTitles([
        sprinter({ line: { key: "sprinter.lineNew", args: {} } }),
        sprinter(),
      ]),
    ).toHaveLength(1);
  });

  it("an unknown value type drops the title", () => {
    expect(
      sayTitles([
        sprinter({
          line: {
            key: "sprinter.line",
            args: {
              count: { count: 14 },
              amount: { roman: "XIV" },
              span: { duration: 28.4 },
            },
          },
        }),
      ]),
    ).toEqual([]);
  });

  it("a value of the wrong type for its argument drops the title", () => {
    expect(
      sayTitles([
        sprinter({
          line: {
            key: "sprinter.line",
            args: {
              count: { numeral: 14 },
              amount: { numeral: 14 },
              span: { duration: 28.4 },
            },
          },
        }),
      ]),
    ).toEqual([]);
  });

  it("a missing argument drops the title", () => {
    expect(
      sayTitles([
        sprinter({
          line: {
            key: "sprinter.line",
            args: { count: { count: 14 }, amount: { numeral: 14 } },
          },
        }),
      ]),
    ).toEqual([]);
  });

  it("an argument the key does not take drops the title", () => {
    expect(
      sayTitles([
        sprinter({ name: { key: "sprinter.name", args: { x: { count: 1 } } } }),
      ]),
    ).toEqual([]);
  });

  it("never chooses words from kind", () => {
    const [said] = sayTitles([
      sprinter({ kind: "nonsense", name: { key: "jinx.name", args: {} } }),
    ]);
    expect(said?.name).toBe("Great minds");
  });
});

describe("the closing line", () => {
  it("is the room's, or alone the solver's", () => {
    expect(closingLine(false)).toBe("We solved the puzzle.");
    expect(closingLine(true)).toBe("You solved the puzzle.");
  });
});
