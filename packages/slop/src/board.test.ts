import { describe, expect, it } from "vitest";
import { compile } from "@crossy/studio";
import { finished, isNameOnly, turnsOf } from "./board";
import { ASKED, meaning, testBoard } from "./testBoard";

describe("reading a board", () => {
  it("finds every entry, by the number a solver sees", async () => {
    const { entries } = await testBoard();
    expect(entries.find((e) => e.id === "16A")?.letters).toBe("SCARECROW");
    expect(entries).toHaveLength(30);
    const barn = entries.find((e) => e.letters === "BARN")!;
    expect(barn.theme).toBe(true);
    expect(
      barn.crosses.map((id) => entries.find((e) => e.id === id)!.letters),
    ).toEqual(["ADBLOCKER", "GOAT", "EIRE", "ETNA"]);
  });
  it("knows how an answer is written, and says when that is a guess", async () => {
    const { entries } = await testBoard();
    const tea = entries.find((e) => e.letters === "HERBALTEA")!;
    expect(tea).toMatchObject({ written: "herbal tea", guess: false });
    expect(tea.means).toContain("what herbaltea is");
  });
});

describe("how many ways a word can be read", () => {
  const group = (headword: string, n: number) => ({
    headword,
    kind: "noun" as const,
    form: null,
    source: "wordnet" as const,
    senses: Array.from({ length: n }, (_, i) => ({
      text: `${i}`,
      labels: [],
      cautions: [],
    })),
  });
  it("counts ordinary meanings, and none of a set of initials", () => {
    const beat = {
      ...meaning("BEAT"),
      groups: [group("beat", 6), group("beat", 7)],
    };
    expect(turnsOf(beat)).toBe(13);
    expect(turnsOf({ ...meaning("NHL"), groups: [group("NHL", 4)] })).toBe(0);
    expect(turnsOf(null)).toBe(0);
  });
});

describe("a name", () => {
  it("is an answer with no ordinary meaning", () => {
    expect(isNameOnly(meaning("ETNA", { names: ["volcano in Sicily"] }))).toBe(
      true,
    );
    expect(isNameOnly(meaning("ETNA", { headword: "Etna" }))).toBe(true);
    expect(
      isNameOnly(
        meaning("REED", { headword: "reed", names: ["American singer"] }),
      ),
    ).toBe(false);
    expect(isNameOnly(null)).toBe(false);
  });
  it("is marked where few would know it, and an ordinary word is not, whatever the model said", async () => {
    const { entries } = await testBoard(["AGEE", "BANG"]);
    const few = entries.filter((e) => e.fewKnow).map((e) => e.letters);
    expect(few).toEqual(["AGEE"]);
  });
});

describe("the finished document", () => {
  it("INV-S12: compiles with every letter and clue accepted, and says a filler and a suggestion made them", async () => {
    const board = await testBoard();
    const texts = Object.fromEntries(
      board.entries.map((e) => [e.id, `Clue for ${e.id}`]),
    );
    const { document, problems } = finished(board, texts, {
      title: "Field Work",
      at: "2026-01-01T00:00:00.000Z",
      seed: 3,
    });
    expect(problems).toEqual([]);
    const { puzzle, title, author } = compile(document!);
    expect([title, author]).toEqual(["Field Work", "Slop"]);
    expect(puzzle.clues.across[0]).toMatchObject({
      number: 1,
      text: "Clue for 1A",
    });
    expect(document!.answers["HERBALTEA"]!.answer).toBe("herbal tea");
    expect(document!.answers["HERBALTEA"]!.clues[0]!.source).toBe("suggested");
    expect(Object.values(document!.autofill.runs)).toHaveLength(1);
  });
  it("is none when an entry has no clue", async () => {
    const board = await testBoard();
    const { document, problems } = finished(
      board,
      {},
      { title: "x", at: "2026-01-01T00:00:00.000Z", seed: 3 },
    );
    expect(document).toBeNull();
    expect(problems.length).toBeGreaterThan(0);
  });
  it("is of the size that was asked for", async () => {
    expect((await testBoard()).rows).toHaveLength(ASKED.size);
  });
});
