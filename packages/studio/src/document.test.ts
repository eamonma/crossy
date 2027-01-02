// vectors/studio/document.json and create.json, which come before the code they pin.
import { describe, expect, it } from "vitest";
import { createDocument, validate } from "./index";
import type { NewPuzzleOptions, Violation } from "./index";
import {
  draw,
  edited,
  expectMatch,
  readVectors,
  type Drawn,
  type Edit,
} from "./testing";

interface DocumentCase {
  readonly name: string;
  readonly given: Drawn;
  readonly edit?: readonly Edit[];
  readonly then: readonly Violation[];
}

for (const file of ["document.json", "files/document.json"])
  describe(`vectors/studio/${file}`, () => {
    for (const c of readVectors<DocumentCase>(file))
      it(c.name, () => {
        expect(validate(edited(draw(c.given), c.edit ?? []))).toEqual(c.then);
      });
  });

describe("vectors/studio/create.json", () => {
  interface CreateCase {
    readonly name: string;
    readonly when: NewPuzzleOptions;
    readonly then: { readonly answers?: unknown };
  }
  for (const c of readVectors<CreateCase>("create.json"))
    it(c.name, () => {
      const document = createDocument(c.when);
      expectMatch(document, c.then);
      if (c.then.answers !== undefined)
        expect(document.answers).toEqual(c.then.answers);
      expect(validate(document)).toEqual([]);
      expect(document.grid.squares.every((s) => s.kind === "open")).toBe(true);
    });
});

describe("validate", () => {
  it("INV-S4: calls anything that is not a document broken, and never throws", () => {
    for (const value of [null, 7, "x", [], {}, { grid: { squares: [null] } }])
      expect(validate(value).length).toBeGreaterThan(0);
  });
});
