import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { hashesIn, hashOf } from "../scripts/exclusions";
import { listBytes, shippedList } from "../scripts/shippedList";
import { hasBit, members } from "./bits";
import { Lexicon, wordAt } from "./lexicon";
import { decodeWordList, encodeWordList } from "./wordList";
import { WORD_LISTS, wordListFor } from "./wordLists";

const header = { id: "t", version: "1", minScore: 1, notice: "Free\nto use." };
const all = (lex: Lexicon) =>
  [...lex.tables.values()].flatMap((t) =>
    Array.from({ length: t.n }, (_, i) => [wordAt(t, i), t.scores[i]!]),
  );

describe("the word list file", () => {
  test("reads back every word and score, best score first and then alphabetical", () => {
    const words = [
      ["CATS", 50],
      ["CAT", 90],
      ["CATALOG", 60],
      ["DOG", 90],
      ["ARE", 100],
      ["COT", 40],
    ] as const;
    const file = decodeWordList(encodeWordList(header, words));
    expect(file.header).toEqual({ ...header, words: 6 });
    expect(all(file.lexicon).filter(([w]) => String(w).length === 3)).toEqual([
      ["ARE", 100],
      ["CAT", 90],
      ["DOG", 90],
      ["COT", 40],
    ]);
    for (const [w, s] of words) expect(file.lexicon.scoreOf(w)).toBe(s);
    expect(file.lexicon.size).toBe(6);
  });

  test("keeps which words are crude", () => {
    const words = [
      ["ARE", 60],
      ["BAR", 90],
      ["CAR", 60],
      ["CATS", 60],
    ] as const;
    const { lexicon } = decodeWordList(
      encodeWordList(header, words, (w) => w === "BAR" || w === "CATS"),
    );
    const crude = [...lexicon.tables.values()].flatMap((t) =>
      members(t.crude).map((id) => wordAt(t, id)),
    );
    expect(crude).toEqual(["BAR", "CATS"]);
  });

  test("refuses a file that is not one, or is cut short", () => {
    const bytes = encodeWordList(header, [
      ["CAT", 50],
      ["DOG", 50],
    ]);
    expect(() => decodeWordList(bytes.subarray(0, 40))).toThrow();
    expect(() => decodeWordList(bytes.subarray(0, -4))).toThrow("cut short");
    expect(() => decodeWordList(new Uint8Array([60, 33, 10, 1]))).toThrow(
      "Not a word list file",
    );
  });
});

describe("Lexicon", () => {
  const lex = Lexicon.fromEntries([
    ["CAT", 60],
    ["CAR", 55],
    ["ARE", 70],
    ["cat", 99],
    ["CAT", 40],
  ]);

  test("keeps ASCII capitals only, and a word's best score (INV-1)", () => {
    expect(lex.size).toBe(3);
    expect(lex.scoreOf("CAT")).toBe(60);
    expect(lex.scoreOf("cat")).toBeNull();
    expect(lex.has("DOG")).toBe(false);
  });

  test("a view with more words keeps which are crude", () => {
    const marked = Lexicon.fromEntries(
      [
        ["CAT", 60],
        ["CAR", 55],
        ["ARE", 70],
      ],
      new Set(["CAR", "CAT"]),
    );
    const table = marked.withWords(["BAT", "ZOO"], 58).tables.get(3)!;
    expect(members(table.crude).map((id) => wordAt(table, id))).toEqual([
      "CAT",
      "CAR",
    ]);
  });

  test("a view with more words leaves the list alone and puts them in order", () => {
    const more = lex.withWords(["ZOO", "CAT", "QUAY", "BAT"], 60);
    expect(more.scoreOf("CAT")).toBe(60);
    expect(more.scoreOf("QUAY")).toBe(60);
    expect(all(more).map(([w]) => w)).toEqual([
      "ARE",
      "BAT",
      "CAT",
      "ZOO",
      "CAR",
      "QUAY",
    ]);
    expect(lex.has("ZOO")).toBe(false);
    expect(lex.withWords(["CAT"], 0)).toBe(lex);
    expect(lex.withWords(["BAT", "ZOO", "QUAY"], 60)).toBe(more);
  });
});

describe("the shipped list", () => {
  const info = WORD_LISTS[0]!;
  const { header: head, lexicon } = shippedList();

  test("is the file the catalog describes", () => {
    const bytes = listBytes();
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(info.sha256);
    expect(lexicon.size).toBe(info.words);
    expect(head).toMatchObject({
      id: info.id,
      version: info.version,
      words: info.words,
      minScore: info.minScore,
    });
    expect(wordListFor(info)).toBe(info);
    expect(wordListFor({ id: "cwl", version: "0" })).toBeNull();
  });

  test("carries its licence, whole, inside the file", () => {
    const licence = readFileSync(
      new URL("../words/cwl-LICENSE.txt", import.meta.url),
      "utf8",
    );
    expect(head.notice).toBe(licence);
    expect(licence).toContain(info.copyright);
  });

  test("marks the crude words, and only those", () => {
    const crude = hashesIn("crude");
    let marked = 0;
    let wrong = 0;
    for (const t of lexicon.tables.values())
      for (let i = 0; i < t.n; i++) {
        const is = hasBit(t.crude, i);
        if (is) marked++;
        if (is !== crude.has(hashOf(wordAt(t, i)))) wrong++;
      }
    expect(marked).toBeGreaterThan(800);
    expect(wrong).toBe(0);
  });

  test("holds no excluded word, and keeps to its scores", () => {
    const excluded = hashesIn("excluded");
    expect(excluded.size).toBeGreaterThan(100);
    let found = 0;
    for (const t of lexicon.tables.values())
      for (let i = 0; i < t.n; i++) {
        if (excluded.has(hashOf(wordAt(t, i)))) found++;
        if (t.scores[i]! < info.minScore || t.scores[i]! > info.maxScore)
          throw new Error("A score is out of range.");
      }
    // A count, so a failure never prints one.
    expect(found).toBe(0);
  });
});
