// vectors/studio/document.json and create.json, which come before the code they pin.
import { describe, expect, it } from "vitest";
import { createDocument, validate } from "./index";
import type { NewPuzzleOptions, Violation } from "./index";
import { draw, expectMatch, readVectors, type Drawn } from "./testing";

interface Edit {
  readonly at: readonly (string | number)[];
  /** Absent: take the value out. */
  readonly value?: unknown;
}
interface DocumentCase {
  readonly name: string;
  readonly given: Drawn;
  readonly edit?: readonly Edit[];
  readonly then: readonly Violation[];
}

function edited(document: unknown, edits: readonly Edit[]): unknown {
  const copy = structuredClone(document);
  for (const { at, value } of edits) {
    const path = [...at];
    const key = path.pop()!;
    const owner = path.reduce<unknown>(
      (part, step) => (part as Record<string | number, unknown>)[step],
      copy,
    ) as Record<string | number, unknown>;
    if (value !== undefined) owner[key] = value;
    else if (Array.isArray(owner)) owner.splice(Number(key), 1);
    else delete owner[key];
  }
  return copy;
}

describe("vectors/studio/document.json", () => {
  for (const c of readVectors<DocumentCase>("document.json"))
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
