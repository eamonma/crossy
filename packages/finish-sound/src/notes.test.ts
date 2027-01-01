// The rule against its vectors (vectors/finish-sound), and what holds for every grid there is.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LANDS_AT, LASTS, NOTES, readNotes } from "./index";
import type { Grid, Note } from "./index";

const VECTORS = new URL("../../../vectors/finish-sound/", import.meta.url);
interface Case {
  readonly name: string;
  readonly given: { readonly grid: readonly string[] };
  readonly then: { readonly notes: readonly Note[] };
}
const CASES = JSON.parse(
  readFileSync(new URL("notes.json", VECTORS), "utf8"),
) as readonly Case[];

const gridOf = (lines: readonly string[]): Grid => ({
  rows: lines.length,
  cols: lines[0]!.length,
  blocks: new Set(
    [...lines.join("")].flatMap((square, cell) =>
      square === "#" ? [cell] : [],
    ),
  ),
});

describe("the notes of a puzzle", () => {
  it("has no vector file that nothing here runs", () => {
    expect(readdirSync(VECTORS).sort()).toEqual(["README.md", "notes.json"]);
  });

  it.each(CASES.map((one) => [one.name, one] as const))("%s", (_, one) => {
    expect(readNotes(gridOf(one.given.grid))).toEqual(one.then.notes);
  });

  it("makes every note that it says it can, and no other", () => {
    const made = new Set(
      CASES.flatMap(({ then }) => then.notes.map(({ note }) => note)),
    );
    expect([...made].sort((a, b) => a - b)).toEqual(NOTES);
  });

  it("INV-6: reads where a puzzle is black and nothing else of it", () => {
    const grid = gridOf(CASES[0]!.given.grid);
    const seen = new Set<PropertyKey>();
    readNotes(
      new Proxy(grid, {
        get(target, key) {
          seen.add(key);
          return Reflect.get(target, key) as unknown;
        },
      }),
    );
    expect([...seen].sort()).toEqual(["blocks", "cols", "rows"]);
  });

  it("is over before the landing, in order, on squares that take a letter, whatever the grid", () => {
    let seed = 7;
    const random = (): number =>
      (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 2000; i += 1) {
      const [rows, cols] = [
        1 + Math.floor(random() * 25),
        1 + Math.floor(random() * 25),
      ];
      const black = random() * 0.6;
      const blocks = new Set(
        Array.from({ length: rows * cols }, (_, cell) => cell).filter(
          () => random() < black,
        ),
      );
      const notes = readNotes({ rows, cols, blocks });
      expect(notes.length).toBeLessThanOrEqual(8);
      let last = -1;
      for (const { note, at, left, right, squares } of notes) {
        expect(NOTES).toContain(note);
        expect(at).toBeGreaterThan(last);
        expect(at).toBeLessThan(LANDS_AT);
        last = at;
        expect(Math.max(left, right)).toBeLessThan(1);
        expect(squares.length).toBeGreaterThan(0);
        for (const cell of squares) {
          expect(blocks.has(cell)).toBe(false);
          expect(cell).toBeLessThan(rows * cols);
        }
      }
    }
    expect(LASTS).toBeGreaterThan(LANDS_AT);
  });
});
