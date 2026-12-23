import { describe, expect, it } from "vitest";
import { chooseSets, keptOut, readWords } from "./words";
import type { ThemeWord } from "./work";

const word = (written: string): ThemeWord => ({
  written,
  letters: written.toUpperCase().replace(/[^A-Z]/g, ""),
});
const ask = { words: "ham", size: 9, level: "easy" } as const;
const reply = (more: object = {}) => ({
  verdict: "make",
  names: [],
  title: "Sunday Best",
  idea: "Everything here has been near a roast.",
  turned: null,
  words: [
    { written: "Glaze" },
    { written: "Deli counter" },
    { written: "Rye" },
  ],
  ...more,
});

describe("reading the words step", () => {
  it("counts letters itself, and says why each one it leaves out will not do", () => {
    const got = readWords(ask, reply(), null, []);
    expect(got).toMatchObject({
      verdict: "make",
      title: "Sunday Best",
      words: [{ written: "Glaze", letters: "GLAZE" }],
    });
    expect(got.leftOut).toHaveLength(2);
    expect(got.leftOut[0]).toContain("11 letters");
    expect(got.leftOut[1]).toContain("3 letters");
  });
  it("takes accents off by the rule every square is held to (INV-1)", () => {
    const got = readWords(
      ask,
      reply({ words: [{ written: "Jambón" }, { written: "Route 66" }] }),
      null,
      [],
    );
    expect(got.words).toEqual([{ written: "Jambón", letters: "JAMBON" }]);
  });
  it("leaves out an answer that shares a word with one before it", () => {
    const got = readWords(
      ask,
      reply({
        words: [
          { written: "Pig pen" },
          { written: "Pen pal" },
          { written: "Guinea pig" },
        ],
      }),
      null,
      [],
    );
    // PEN and PIG are three letters, too short to count as the same idea; PIGPEN inside another is not.
    expect(got.words.map((w) => w.letters)).toEqual([
      "PIGPEN",
      "PENPAL",
      "GUINEAPIG",
    ]);
    const again = readWords(
      ask,
      reply({ words: [{ written: "Honey ham" }, { written: "Honey bun" }] }),
      null,
      [],
    );
    expect(again.words.map((w) => w.letters)).toEqual(["HONEYHAM"]);
  });
  it("INV-6: an answer the title or the idea gives away is dropped, and the title stands", () => {
    const got = readWords(
      ask,
      reply({ words: [{ written: "Roast" }, { written: "Glaze" }] }),
      null,
      [],
    );
    expect(got.title).toBe("Sunday Best");
    expect(got.words.map((w) => w.letters)).toEqual(["GLAZE"]);
  });
  it("a title that says the name the words are kept for is no title, and nor is such an idea", () => {
    const about = { ...ask, words: "Priya's 40th, she rows" };
    const got = readWords(
      about,
      reply({
        names: ["Priya"],
        title: "Priya Rows On",
        idea: "Forty years of Priya.",
      }),
      null,
      [],
    );
    expect(got).toMatchObject({ names: ["Priya"], title: null, idea: null });
  });
  it("a name that is not in the words is not one they are kept for", () => {
    expect(readWords(ask, reply({ names: ["Dave"] }), null, []).names).toEqual(
      [],
    );
  });
  it("a refusal says nothing but that", () => {
    const got = readWords(ask, reply({ verdict: "refuse" }), null, []);
    expect(got).toMatchObject({
      verdict: "refuse",
      title: null,
      idea: null,
      words: [],
    });
  });
  it("a verdict nobody knows is no answer, and never a pass", () => {
    expect(
      readWords(ask, reply({ verdict: "sure" }), null, []).verdict,
    ).toBeNull();
    expect(readWords(ask, null, null, []).verdict).toBeNull();
  });
  it("words that were turned always come with a line that says so", () => {
    const turned = readWords(
      ask,
      reply({ verdict: "turn", turned: "This one is about glaze in general." }),
      null,
      [],
    );
    expect(turned.verdict).toBe("turn");
    expect(turned.turned).not.toContain("glaze");
    expect(turned.turned).toBeTruthy();
  });
  it("a second round keeps the first one's words and title, and cannot turn a pass into anything else", () => {
    const first = readWords(ask, reply(), null, []);
    const second = readWords(
      ask,
      reply({
        title: "Another",
        words: [{ written: "Brine" }, { written: "Glaze" }],
      }),
      first,
      [],
    );
    expect(second.title).toBe("Sunday Best");
    expect(second.words.map((w) => w.letters)).toEqual(["GLAZE", "BRINE"]);
  });
  it("a second round's refusal is still a refusal", () => {
    const first = readWords(ask, reply(), null, []);
    expect(
      readWords(ask, reply({ verdict: "refuse" }), first, []).verdict,
    ).toBe("refuse");
  });
  it("an answer that is not to be used is left out", () => {
    expect(readWords(ask, reply(), null, ["GLAZE"]).words).toEqual([]);
  });
});

describe("sets of answers that fit a grid", () => {
  it("are answers whose lengths pair up, or one odd length for the middle", () => {
    const sets = chooseSets(
      ["glaze", "brine", "pigpen", "trotter"].map(word),
      ask,
    );
    expect(sets.length).toBeGreaterThan(0);
    expect(sets[0]!.map((w) => w.letters)).toEqual([
      "GLAZE",
      "BRINE",
      "TROTTER",
    ]);
  });
  it("hold at most one answer that the words asked for would give away", () => {
    const about = { ...ask, words: "pigpen gossip and mud" };
    const sets = chooseSets(
      ["pigpen", "gossip", "trough", "wallow"].map(word),
      about,
    );
    for (const set of sets)
      expect(
        set.filter((w) => ["PIGPEN", "GOSSIP"].includes(w.letters)).length,
      ).toBeLessThan(2);
  });
  it("are none for one word", () => {
    expect(chooseSets([word("glaze")], ask)).toEqual([]);
  });
});

describe("what the builder is kept from", () => {
  it("INV-6: every word of four letters or more in a line people see, its plural and its singular", () => {
    const out = keptOut(["Movie Nights at the Ice Rink"], []);
    for (const w of ["MOVIE", "MOVIES", "NIGHT", "NIGHTS", "RINK", "ICERINK"])
      expect(out).toContain(w);
    expect(out).not.toContain("THE");
    expect(out).not.toContain("ICE");
  });
  it("the words inside a theme answer, but never the answer", () => {
    const out = keptOut([], [word("night"), word("honey glaze")]);
    expect(out).toContain("HONEY");
    expect(out).toContain("GLAZED");
    expect(out).not.toContain("NIGHT");
  });
});
