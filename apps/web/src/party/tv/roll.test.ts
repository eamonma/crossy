// Roll call (owner ruling 2026-12-19): the everyday solve screen. Each person present keeps a row in
// room order, with the clue they are on; two on one word share it once. Pure.
import { describe, expect, it } from "vitest";
import type { Clue } from "../../domain/types";
import type { StripMember } from "./strip";
import type { NewestWord } from "./words";
import { litClues, rollFit, rollRows, ROLL_UNITS } from "./roll";

const clue = (
  number: number,
  direction: Clue["direction"],
  cells: number[],
  text = "A clue",
): Clue => ({ number, direction, cells, text });

const A1 = clue(1, "across", [0, 1, 2], "Opening words");
const A4 = clue(4, "across", [3, 4, 5]);
const D1 = clue(1, "down", [0, 3, 6]);
const PUZZLE = { acrossClues: [A1, A4], downClues: [D1] };

const member = (userId: string, name: string): StripMember => ({
  userId,
  name,
  initial: name.charAt(0),
  color: "#e5484d",
  avatarUrl: null,
  glow: "on",
});

const BART = member("bart", "Bartholomew");
const SENA = member("sena", "Sena");
const MARA = member("mara", "Mara");
const IVO = member("ivo", "Ivo");

const word = (userId: string, c: Clue, inset = 0): NewestWord => ({
  userId,
  cells: c.cells,
  cell: c.cells[0]!,
  inset,
});

describe("litClues", () => {
  it("finds each person's clue from their word and groups two people on one word, newest first", () => {
    const lit = litClues(
      PUZZLE,
      [word("bart", A1), word("sena", A1, 1), word("mara", D1)],
      [BART, SENA, MARA],
      new Map([
        ["bart", 100],
        ["sena", 300],
        ["mara", 200],
      ]),
      new Set(["bart", "sena", "mara"]),
    );
    expect(lit.map((l) => [l.key, l.people.map((p) => p.userId)])).toEqual([
      ["1A", ["sena", "bart"]],
      ["1D", ["mara"]],
    ]);
    expect(lit[0]!.resting).toBe(false);
  });

  it("a clue rests only when everyone on it rests", () => {
    const lit = litClues(
      PUZZLE,
      [word("bart", A1), word("sena", A1, 1), word("ivo", A4)],
      [BART, SENA, IVO],
      new Map(),
      new Set(["sena"]),
    );
    expect(lit.find((l) => l.key === "1A")!.resting).toBe(false);
    expect(lit.find((l) => l.key === "4A")!.resting).toBe(true);
  });
});

describe("rollRows", () => {
  it("keeps room order; the first on a word carries its clue and the next says whom they are with", () => {
    const lit = litClues(
      PUZZLE,
      [word("bart", A1), word("sena", A1, 1)],
      [BART, SENA, MARA],
      new Map([
        ["bart", 100],
        ["sena", 300],
      ]),
      new Set(["bart", "sena"]),
    );
    const rows = rollRows([BART, SENA, MARA], lit);
    expect(rows.map((r) => r.member.userId)).toEqual(["bart", "sena", "mara"]);
    expect(rows[0]).toMatchObject({ first: true, partner: null });
    expect(rows[0]!.lit!.key).toBe("1A");
    // Bartholomew carries the clue; Sena's row reads "Sena with Bartholomew, 1 Across".
    expect(rows[1]).toMatchObject({ first: false, partner: "Bartholomew" });
    expect(rows[2]).toMatchObject({ lit: null, first: false, partner: null });
  });
});

describe("rollFit", () => {
  const long = "x".repeat(70);

  it("gives a clue two lines while everyone fits", () => {
    const members = [BART, SENA, MARA];
    const l = litClues(
      { acrossClues: [clue(1, "across", [0], long), A4], downClues: [D1] },
      [word("bart", clue(1, "across", [0], long)), word("mara", D1)],
      members,
      new Map(),
      new Set(),
    );
    expect(rollFit(rollRows(members, l), false)).toEqual({
      lines: 2,
      shown: 3,
    });
  });

  it("drops to one line a clue before it drops a person, and the QR's seat costs the clues a line", () => {
    const members = Array.from({ length: 6 }, (_, i) =>
      member(`p${i}`, `P${i}`),
    );
    const clues = [0, 1, 2].map((i) => clue(i + 1, "across", [i], long));
    const l = litClues(
      { acrossClues: clues, downClues: [] },
      clues.map((c, i) => word(members[i]!.userId, c)),
      members,
      new Map(),
      new Set(),
    );
    const rows = rollRows(members, l);
    expect(rollFit(rows, false)).toEqual({ lines: 2, shown: 6 });
    expect(rollFit(rows, true)).toEqual({ lines: 1, shown: 6 });
  });

  it("past what one line holds, shows as many people as fit and counts the rest", () => {
    const members = Array.from({ length: 10 }, (_, i) =>
      member(`p${i}`, `P${i}`),
    );
    const l = litClues(
      {
        acrossClues: members.map((_, i) => clue(i + 1, "across", [i], long)),
        downClues: [],
      },
      members.map((m, i) => word(m.userId, clue(i + 1, "across", [i], long))),
      members,
      new Map(),
      new Set(),
    );
    const fit = rollFit(rollRows(members, l), true);
    expect(fit.lines).toBe(1);
    expect(fit.shown).toBeLessThan(10);
    expect(fit.shown).toBeGreaterThan(3);
  });

  it("a name too long for its line takes another, and the rows make room for it", () => {
    const LONG = "Wilhelmina Cholmondeley-Featherstone, Baroness";
    const fit = (name: string) =>
      rollFit(
        rollRows(
          Array.from({ length: 10 }, (_, i) => member(`p${i}`, name)),
          [],
        ),
        false,
      ).shown;
    expect(fit("Mara")).toBe(10);
    expect(fit(LONG)).toBeLessThan(10);
  });

  it("a name that fits its line with its clue's number costs the clues nothing", () => {
    const names = [
      "Wilhelmina Cholmondeley-Featherstone",
      "Sena",
      "Ivo",
      "Lux",
    ];
    const members = names.map((name, i) => member(`p${i}`, name));
    const clues = members.map((_, i) => clue(i + 1, "down", [i], long));
    const l = litClues(
      { acrossClues: [], downClues: clues },
      clues.map((c, i) => word(members[i]!.userId, c)),
      members,
      new Map(),
      new Set(),
    );
    // Four clues of two lines and the join code's seat only just fit: one more line of a name
    // would take a line from every clue.
    expect(rollFit(rollRows(members, l), true)).toEqual({ lines: 2, shown: 4 });
  });

  it("holds the roll's height in TV units", () => {
    expect(ROLL_UNITS).toBe(49);
  });
});
