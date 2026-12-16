/**
 * Runs sentences against vectors/endgame/sentences.json and holds it to the key list in
 * vectors/endgame/sentence-keys.json, both written before the function (CLAUDE.md house rule;
 * design/post-game/ENDGAME.md sections 6 and 8).
 *
 * The key list is the contract with every device's copy catalog (section 6.5). This package
 * cannot read the catalog, since it imports nothing but the engine, so the check has two
 * halves: here, `sentences` emits only listed keys with exactly their listed arguments; in
 * packages/copy/src/sentenceKeys.test.ts, the catalog has a message for every listed key.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  openingAndFinish,
  PICKER_NUMBERS,
  SENTENCE_KEYS,
  sentences,
  shortLine,
} from "./index";
import type {
  EndgamePick,
  PickerNumbers,
  PlayLog,
  Sentence,
  Word,
} from "./index";

const here = dirname(fileURLToPath(import.meta.url));
const vectors = resolve(here, "../../../vectors/endgame");
const read = (file: string): unknown =>
  JSON.parse(readFileSync(resolve(vectors, file), "utf8"));

interface SentenceCase {
  readonly name: string;
  readonly intent: string;
  /** Who typed the wrong letter: known to the case, absent from the pick (section 6.1). */
  readonly typist?: string;
  readonly given: {
    readonly windowSeconds: number;
    readonly pick: EndgamePick;
  };
  readonly then: Sentence[];
  /** The pick's one-line short form. Absent on the cases older than version 3: it is `then[0]`. */
  readonly short?: Sentence;
}

interface KeyList {
  readonly prefix: string;
  readonly valueTypes: string[];
  readonly keys: {
    key: string;
    args: Record<string, string>;
    retired?: true;
  }[];
}

const cases = read("sentences.json") as SentenceCase[];
const keyList = read("sentence-keys.json") as KeyList;
/** The keys the picker may emit. A retired key stays in the list for devices and is not one. */
const listed = new Map(
  keyList.keys.filter((k) => k.retired !== true).map((k) => [k.key, k.args]),
);
const retired = keyList.keys
  .filter((k) => k.retired === true)
  .map((k) => k.key);

/** Every string anywhere in a value, however deep. */
function stringsIn(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(stringsIn);
  if (value !== null && typeof value === "object") {
    return Object.values(value).flatMap(stringsIn);
  }
  return [];
}

/** Hold one sentence to the key list: a listed key, exactly its arguments, each of its type. */
function expectListed(sentence: Sentence, label: string): void {
  const args = listed.get(sentence.key);
  expect(args, `${label}: ${sentence.key} is a listed key`).toBeDefined();
  expect(
    Object.keys(sentence.args).sort(),
    `${label}: ${sentence.key}`,
  ).toEqual(Object.keys(args!).sort());
  for (const [name, value] of Object.entries(sentence.args)) {
    // A value is an object with exactly one member, whose name is its type (section 6.2).
    expect(Object.keys(value), `${label}: ${sentence.key}.${name}`).toEqual([
      args![name],
    ]);
    const inner = Object.values(value)[0] as unknown;
    switch (args![name]) {
      case "user":
        expect(typeof inner).toBe("string");
        break;
      case "clue":
        expect(Object.keys(inner as object).sort()).toEqual([
          "direction",
          "number",
        ]);
        break;
      case "duration":
      case "time":
        expect(Number.isFinite(inner)).toBe(true);
        expect(inner as number).toBeGreaterThanOrEqual(0);
        break;
      case "count":
      case "number":
        expect(Number.isInteger(inner)).toBe(true);
        expect(inner as number).toBeGreaterThanOrEqual(0);
        break;
      default:
        throw new Error(`${label}: unknown value type ${String(args![name])}`);
    }
  }
}

describe("vectors/endgame/sentence-keys.json", () => {
  it("lists each key once, every argument of a known value type", () => {
    expect(keyList.prefix).toBe("endgame.pick");
    expect(keyList.keys.length).toBeGreaterThan(0);
    expect(new Set(keyList.keys.map((k) => k.key)).size).toBe(
      keyList.keys.length,
    );
    for (const { key, args, retired: flag } of keyList.keys) {
      // `retired` is the one optional member, and only ever true.
      expect([undefined, true], key).toContain(flag);
      for (const type of Object.values(args)) {
        expect(keyList.valueTypes, key).toContain(type);
      }
      // One plural per message, the catalog's limit (section 6.2).
      expect(
        Object.values(args).filter((type) => type === "count").length,
        key,
      ).toBeLessThanOrEqual(1);
    }
  });

  it("the package's key table is the list less its retired keys, key for key and argument for argument", () => {
    expect(SENTENCE_KEYS).toStrictEqual(Object.fromEntries(listed));
  });

  it("the first-word sentence is retired: listed for devices, emitted for no pick (ENDGAME.md section 2, ruling 25)", () => {
    expect(retired).toEqual(["opening.word"]);
    for (const key of retired) expect(key in SENTENCE_KEYS, key).toBe(false);
  });
});

describe("vectors/endgame/sentences.json", () => {
  it("holds cases, each named once", () => {
    expect(cases.length).toBeGreaterThan(0);
    expect(new Set(cases.map((c) => c.name)).size).toBe(cases.length);
  });

  for (const c of cases) {
    it(c.name, () => {
      expect(sentences(c.given.pick, c.given.windowSeconds)).toStrictEqual(
        c.then,
      );
      expect(shortLine(c.given.pick, c.given.windowSeconds)).toStrictEqual(
        c.short ?? c.then[0],
      );
    });
  }

  it("a beat says its short form and nothing else (ENDGAME.md section 5.8)", () => {
    const beats = cases.filter((c) => c.given.pick.tier === "beat");
    expect(beats.length).toBeGreaterThan(0);
    for (const c of beats) {
      expect(c.then, c.name).toStrictEqual([c.short]);
    }
  });

  it("every short form is a listed key with its arguments", () => {
    for (const c of cases) {
      expectListed(shortLine(c.given.pick, c.given.windowSeconds), c.name);
    }
  });

  it("emits every listed key at least once, as a sentence or a short form, and only listed keys with their listed arguments", () => {
    const emitted = new Set<string>();
    for (const c of cases) {
      for (const sentence of [
        ...sentences(c.given.pick, c.given.windowSeconds),
        shortLine(c.given.pick, c.given.windowSeconds),
      ]) {
        expectListed(sentence, c.name);
        emitted.add(sentence.key);
      }
    }
    expect([...emitted].sort()).toEqual([...listed.keys()].sort());
  });

  it("has a case for every kind of stored pick (ENDGAME.md section 8)", () => {
    expect([...new Set(cases.map((c) => c.given.pick.kind))].sort()).toEqual(
      [
        "break",
        "check",
        "first-letter",
        "first-square",
        "last-square",
        "no-placement",
        "run",
        "silence",
        "traded",
        "vote",
        "written-over",
        "wrong-letter",
        "surge",
        "many-hands",
        "everyone-in",
        "halfway",
        "long-one",
        "two-at-once",
        "ten-to-go",
        "full-not-done",
        "two-hands",
      ].sort(),
    );
  });

  it("a wrong-letter sentence never names who typed it: the typist is in no pick and in no value (ENDGAME.md section 6.1)", () => {
    const wrongLetters = cases.filter(
      (c) => c.given.pick.kind === "wrong-letter",
    );
    expect(wrongLetters.length).toBeGreaterThan(0);
    for (const c of wrongLetters) {
      // Every wrong-letter case names its typist, so the assertion below is never vacuous.
      expect(c.typist, c.name).toEqual(expect.any(String));
      expect(stringsIn(c.given.pick), c.name).not.toContain(c.typist);
      const said = sentences(c.given.pick, c.given.windowSeconds);
      expect(stringsIn(said), c.name).not.toContain(c.typist);
      // The one person a wrong-letter sentence may name is who replaced or erased it, and
      // only when that is not the typist: a null userId means the typist fixed their own
      // letter, and then the pick names nobody at all.
      const users = said.flatMap((s) =>
        Object.values(s.args).flatMap((v) => ("user" in v ? [v.user] : [])),
      );
      const { userId } = c.given.pick as { userId: string | null };
      // A version 3 beat is one line that names nobody; a full pick names the fixer.
      expect(users, c.name).toEqual(
        userId === null || c.given.pick.tier === "beat" ? [] : [userId],
      );
    }
    // Both are exercised: a letter someone else fixed, and one its typist fixed.
    expect(
      new Set(
        wrongLetters.map(
          (c) => (c.given.pick as { userId: string | null }).userId === null,
        ),
      ).size,
    ).toBe(2);
  });

  it("a written-over pick says one count in both its sentences, the squares written over", () => {
    const counts = new Set<number>();
    for (const c of cases) {
      const { pick } = c.given;
      // Version 3's wiped and back says the count once and then how soon it was back.
      if (pick.kind !== "written-over" || pick.tier !== undefined) continue;
      const said = sentences(pick, c.given.windowSeconds);
      expect(said).toHaveLength(2);
      for (const sentence of said) {
        expect(sentence.args["count"], c.name).toEqual({ count: pick.count });
      }
      // The count is distinct squares, the ones the pick lights.
      expect(pick.count, c.name).toBe(new Set(pick.cells).size);
      counts.add(pick.count);
    }
    // The singular and the plural are both exercised.
    expect(counts.has(1)).toBe(true);
    expect([...counts].some((n) => n > 1)).toBe(true);
  });

  it("INV-6: no sentence holds a letter or formatted text: every string is one of the pick's user ids, or a direction", () => {
    for (const c of cases) {
      const fromPick = new Set(stringsIn(c.given.pick));
      for (const sentence of sentences(c.given.pick, c.given.windowSeconds)) {
        for (const s of stringsIn(sentence.args)) {
          expect(fromPick.has(s), `${c.name}: ${s}`).toBe(true);
          expect(["across", "down"].includes(s) || /^u\d+$/.test(s)).toBe(true);
        }
      }
    }
  });

  it("is pure: a frozen pick is left as it was, and the same pick gives the same sentences twice", () => {
    const freeze = <T>(value: T): T => {
      if (value !== null && typeof value === "object") {
        for (const inner of Object.values(value)) freeze(inner);
        Object.freeze(value);
      }
      return value;
    };
    for (const c of cases) {
      const pick = freeze(structuredClone(c.given.pick));
      const once = sentences(pick, c.given.windowSeconds);
      expect(pick).toStrictEqual(c.given.pick);
      expect(sentences(pick, c.given.windowSeconds)).toStrictEqual(once);
    }
  });
});

describe("sentences and the window", () => {
  const stall = cases.find((c) => c.given.pick.kind === "silence")!.given.pick;

  it("the opening and the finish state no window, so they take none", () => {
    for (const c of cases) {
      const { pick } = c.given;
      if (
        pick.kind !== "first-letter" &&
        pick.kind !== "first-square" &&
        pick.kind !== "last-square" &&
        pick.kind !== "full-not-done" &&
        pick.kind !== "two-hands"
      )
        continue;
      expect(sentences(pick)).toStrictEqual(c.then);
    }
  });

  it("any other kind needs the window its picks were chosen with: omitting it is a type error, and throws", () => {
    // @ts-expect-error a pick that can state a window is not accepted without one
    expect(() => sentences(stall)).toThrow(/windowSeconds/);
  });
});

describe("sentences over openingAndFinish", () => {
  interface OpeningFinishCase {
    readonly name: string;
    readonly given: {
      readonly numbers: PickerNumbers;
      readonly words: Word[];
      readonly log: PlayLog;
    };
  }
  const logs = read("opening-finish.json") as OpeningFinishCase[];

  it("every opening and finish says only listed keys, and the opening one sentence", () => {
    const emitted = new Set<string>();
    for (const c of logs) {
      for (const pick of openingAndFinish(
        c.given.log,
        c.given.words,
        PICKER_NUMBERS,
      )) {
        const said = sentences(pick);
        if (pick.kind === "first-letter") expect(said, c.name).toHaveLength(1);
        for (const sentence of said) {
          expectListed(sentence, c.name);
          emitted.add(sentence.key);
        }
      }
    }
    expect([...emitted].sort()).toEqual([
      "finish.one",
      "finish.plain",
      "finish.two",
      "opening.square",
    ]);
  });
});
