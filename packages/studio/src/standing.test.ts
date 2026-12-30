// vectors/studio/standing.json, place.json and left.json: what stands, putting theme entries in the
// grid, and which of them left it.
import { describe, expect, it } from "vitest";
import { apply, derive, leftTheGrid } from "./index";
import { placeThemeEntries, standingGrid, validate } from "./index";
import type { Command, StandingOptions, ThemePlacement } from "./index";
import {
  draw,
  expectOutcome,
  readVectors,
  type Drawn,
  type Outcome,
} from "./testing";

describe("vectors/studio/standing.json", () => {
  interface StandingCase {
    readonly name: string;
    readonly given: Drawn;
    readonly when?: StandingOptions;
    readonly then: object;
  }
  for (const c of readVectors<StandingCase>("standing.json"))
    it(c.name, () => {
      const document = draw(c.given);
      expect(validate(document), "given is a sound document").toEqual([]);
      expect(standingGrid(document, c.when)).toEqual(c.then);
      expect(standingGrid(document, c.when, derive(document))).toEqual(c.then);
    });
});

describe("vectors/studio/place.json", () => {
  interface PlaceCase {
    readonly name: string;
    readonly given: Drawn;
    readonly when: readonly ThemePlacement[];
    readonly then: Outcome & {
      readonly cannot?: { why: string; squares: readonly number[] };
      readonly unchanged?: true;
    };
  }
  for (const c of readVectors<PlaceCase>("place.json"))
    it(c.name, () => {
      const { then } = c;
      const before = draw(c.given);
      expect(validate(before), "given is a sound document").toEqual([]);
      const placed = placeThemeEntries(before, c.when);
      if (then.cannot !== undefined || placed.status === "cannot") {
        expect(placed).toEqual({ status: "cannot", ...then.cannot });
        return;
      }
      const after = placed.commands.reduce<typeof before>(apply, before);
      expect(validate(after), "INV-S4").toEqual([]);
      if (then.unchanged) expect(placed.commands).toEqual([]);
      expectOutcome(after, then);
      const { entries } = derive(after);
      for (const { letters, to } of c.when)
        expect(entries).toContainEqual(
          expect.objectContaining({ letters, ...to }),
        );
    });
});

describe("vectors/studio/left.json", () => {
  interface LeftCase {
    readonly name: string;
    readonly given: Drawn;
    readonly when: readonly Command[];
    readonly then: readonly string[];
  }
  for (const c of readVectors<LeftCase>("left.json"))
    it(c.name, () => {
      const before = draw(c.given);
      const after = c.when.reduce(apply, before);
      expect(leftTheGrid(derive(before), derive(after))).toEqual(c.then);
      expect(leftTheGrid(derive(before), derive(before))).toEqual([]);
    });
});
