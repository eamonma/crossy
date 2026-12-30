// vectors/studio/merge.json, each case both ways round.
import { describe, expect, it } from "vitest";
import { apply, canonical, merge, validate } from "./index";
import type { Command } from "./index";
import {
  draw,
  expectOutcome,
  readVectors,
  type Drawn,
  type Outcome,
} from "./testing";

interface MergeCase {
  readonly name: string;
  readonly given: Drawn;
  readonly mine: readonly Command[];
  readonly theirs: readonly Command[];
  readonly then:
    { readonly status: "clash" } | ({ readonly status: "merged" } & Outcome);
}

describe("vectors/studio/merge.json", () => {
  for (const c of readVectors<MergeCase>("merge.json"))
    it(c.name, () => {
      const { then } = c;
      const base = draw(c.given);
      expect(validate(base), "given is a sound document").toEqual([]);
      const mine = c.mine.reduce(apply, base);
      const theirs = c.theirs.reduce(apply, base);
      const frozen = canonical([base, mine, theirs]);
      for (const merged of [
        merge(base, mine, theirs),
        merge(base, theirs, mine),
      ]) {
        expect(merged.status).toBe(then.status);
        if (merged.status === "clash" || then.status === "clash") continue;
        expect(validate(merged.document)).toEqual([]);
        expectOutcome(merged.document, then);
      }
      expect(canonical([base, mine, theirs])).toBe(frozen);
    });
});
