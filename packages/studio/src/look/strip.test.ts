// vectors/studio/look/strip.json and check.json: a look as the strip of boards it is published as, and what stops it.
import { describe, expect, it } from "vitest";
import { cutStrip, readStrip } from "@crossy/boards";
import { Looks, check, validate } from "../index";
import { draw, readVectors } from "../testing";
import type { Drawn } from "../testing";

describe("vectors/studio/look/strip.json", () => {
  interface Case {
    readonly name: string;
    readonly given: Drawn;
    readonly then: unknown;
  }
  for (const c of readVectors<Case>("look/strip.json"))
    it(c.name, () => {
      const { look, grid } = draw(c.given);
      const strip = Looks.stripOf(look!, grid);
      expectNear(strip, c.then);
      // What is published is what was made here, every time of it, and a player understands all of it.
      const sent = JSON.parse(JSON.stringify(strip)) as unknown;
      expect(readStrip(sent)).toEqual(sent);
      const { ending } = cutStrip(strip);
      if (ending !== null)
        expect(
          ending.boards.map(({ ms }) => ms).slice(1),
          "no time is worked out again",
        ).toEqual(strip.boards.map(({ ms }) => ms).slice(1));
    });
});

describe("vectors/studio/look/check.json", () => {
  interface Case {
    readonly name: string;
    readonly given: Drawn;
    readonly then: unknown;
  }
  for (const c of readVectors<Case>("look/check.json"))
    it(c.name, () => {
      const document = draw(c.given);
      expect(validate(document)).toEqual([]);
      expect(check(document)).toEqual(c.then);
    });
});

/** As `expectMatch`, with numbers within 0.001 and a null for what is not there. */
function expectNear(actual: unknown, expected: unknown, path = ""): void {
  if (expected === null) expect(actual ?? null, path).toBeNull();
  else if (typeof expected === "number")
    expect(Math.abs((actual as number) - expected), path).toBeLessThan(0.001);
  else if (typeof expected !== "object") expect(actual, path).toBe(expected);
  else {
    expect(actual, path).toBeTypeOf("object");
    if (Array.isArray(expected))
      expect((actual as unknown[]).length, `${path} length`).toBe(
        expected.length,
      );
    for (const [key, value] of Object.entries(expected))
      expectNear(
        (actual as Record<string, unknown>)[key],
        value,
        `${path}.${key}`,
      );
  }
}
