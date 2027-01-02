// vectors/studio/publish.json: what stops a puzzle being published, and what a room is given.
import { describe, expect, it } from "vitest";
import { compile, NotPublishable, publishProblems, validate } from "./index";
import { canonical } from "./canonical";
import { draw, readVectors, type Drawn } from "./testing";

interface PublishCase {
  readonly name: string;
  readonly given: Drawn;
  readonly then: {
    readonly errors?: readonly unknown[];
    readonly warnings?: readonly unknown[];
    readonly compiled?: unknown;
  };
}

describe("vectors/studio/publish.json", () => {
  for (const c of readVectors<PublishCase>("publish.json"))
    it(c.name, () => {
      const { errors = [], warnings = [], compiled } = c.then;
      const document = draw(c.given);
      expect(validate(document), "given is a sound document").toEqual([]);
      expect(publishProblems(document)).toEqual({ errors, warnings });
      const frozen = canonical(document);
      if (compiled === undefined)
        expect(() => compile(document)).toThrow(NotPublishable);
      // Strict: a field that is there and undefined is not a field that is left out.
      else expect(compile(document)).toStrictEqual(compiled);
      expect(canonical(document)).toBe(frozen);
    });

  it("INV-S12: nothing that is kept of a file is published", () => {
    const given: Drawn = {
      grid: ["CAT"],
      meta: { title: "Pets" },
      answers: {
        CAT: {
          clues: [
            {
              id: "c1",
              parts: [{ t: "Pet" }],
              source: "import",
              accepted: true,
            },
          ],
        },
      },
    };
    const kept = {
      from: "ipuz",
      fields: { difficulty: "SECRET" },
      extensions: { "com.example:x": { value: "SECRET", goesWith: "" } },
      squares: { "0/0": { solution: "SECRET" } },
      clues: { c1: { image: "SECRET" } },
    } as const;
    expect(compile(draw({ ...given, kept }))).toStrictEqual(
      compile(draw(given)),
    );
  });

  it("INV-S11: a refusal names codes and nothing of the puzzle", () => {
    const document = draw({
      grid: ["CA."],
      meta: { title: "SECRET" },
      notes: "SECRET",
    });
    try {
      compile(document);
      expect.unreachable();
    } catch (error) {
      expect((error as NotPublishable).problems).toEqual([
        { code: "SQUARE_EMPTY", squares: [2] },
      ]);
      expect((error as Error).message).toBe("not publishable: SQUARE_EMPTY");
    }
  });
});
