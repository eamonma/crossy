// vectors/studio/check.json and warnings.json.
import { describe, expect, it } from "vitest";
import { check, warnings } from "./index";
import { draw, readVectors, type Drawn } from "./testing";

interface Case {
  readonly name: string;
  readonly given: Drawn;
  readonly then: unknown;
}

describe("vectors/studio/check.json", () => {
  for (const c of readVectors<Case>("check.json"))
    it(c.name, () => {
      expect(check(draw(c.given))).toEqual(c.then);
    });
});

describe("vectors/studio/warnings.json", () => {
  for (const c of readVectors<Case>("warnings.json"))
    it(c.name, () => {
      expect(warnings(draw(c.given))).toEqual(c.then);
    });
});
