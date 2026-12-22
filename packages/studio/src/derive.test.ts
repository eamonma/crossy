// vectors/studio/derive.json, and what a vector cannot say: which parts of a view keep their
// identity.
import { describe, expect, it } from "vitest";
import { toFill, type StudioDocument } from "@crossy/protocol/studio";
import { derive } from "./index";
import {
  draw,
  expectMatch,
  plainView,
  readVectors,
  type Drawn,
} from "./testing";

describe("vectors/studio/derive.json", () => {
  interface DeriveCase {
    readonly name: string;
    readonly given: Drawn;
    readonly then: unknown;
  }
  for (const c of readVectors<DeriveCase>("derive.json"))
    it(c.name, () => {
      expectMatch(plainView(derive(draw(c.given))), c.then);
    });
});

describe("a view after a change", () => {
  const TEN = draw({
    grid: ["TEN", "O#O", "NET"],
    rules: { symmetry: "rotational" },
    answers: {
      NET: {
        clues: [
          { id: "c1", parts: [{ t: "Goal" }], source: "maker", accepted: true },
        ],
      },
    },
  });
  const withSquare = (
    document: StudioDocument,
    i: number,
    fields: object,
  ): StudioDocument => ({
    ...document,
    grid: {
      ...document.grid,
      squares: document.grid.squares.map((square, n) =>
        n === i ? ({ ...square, ...fields } as typeof square) : square,
      ),
    },
  });
  const before = derive(TEN);
  /** The slices that a change replaced. */
  const replaced = (after: ReturnType<typeof derive>): string[] =>
    (Object.keys(before.slices) as (keyof typeof before.slices)[]).filter(
      (key) => before.slices[key] !== after.slices[key],
    );

  it("INV-S3: is the same view, part for part, when nothing changed", () => {
    const after = derive(structuredClone(TEN), before);
    expect(replaced(after)).toEqual([]);
    expect(after.entries).toBe(before.entries);
    expect(after.numbers).toBe(before.numbers);
    expect(after.notInGrid).toBe(before.notInGrid);
  });

  it("replaces only the letters, and the entries through the square, on a letter", () => {
    const after = derive(withSquare(TEN, 1, { fill: toFill("O") }), before);
    expect(replaced(after)).toEqual(["letters"]);
    expect(after.entries.map((e, i) => e === before.entries[i])).toEqual([
      false,
      true,
      true,
      true,
    ]);
  });

  it("replaces only its own slice on a mark", () => {
    const circled = derive(withSquare(TEN, 1, { circle: true }), before);
    expect(replaced(circled)).toEqual(["circled"]);
    expect(circled.entries).toBe(before.entries);
    const shaded = derive(withSquare(TEN, 1, { shade: "gray" }), before);
    expect(replaced(shaded)).toEqual(["shaded"]);
  });

  it("replaces the pattern and the structure together on a bar, and never the partners", () => {
    const after = derive(withSquare(TEN, 0, { barRight: true }), before);
    expect(replaced(after)).toEqual(["pattern", "structure"]);
  });

  it("replaces the partners with the symmetry, and nothing else", () => {
    const after = derive(
      { ...TEN, rules: { ...TEN.rules, symmetry: "none" } },
      before,
    );
    expect(replaced(after)).toEqual(["symmetry", "partnersOf"]);
    expect(after.slices.partnersOf(0)).toEqual([]);
  });

  it("numbers the entries again when a changed pattern has as many", () => {
    const small = draw({ grid: [".#..", "...."] });
    const other = draw({ grid: ["..#.", "...."] });
    expect(plainView(derive(other, derive(small)))).toEqual(
      plainView(derive(other)),
    );
  });
});
