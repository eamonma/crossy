// vectors/studio/merge.json, each case both ways round.
import { describe, expect, it } from "vitest";
import { apply, canonical, diff, merge, validate } from "./index";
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

describe("a black square and whose it is", () => {
  const empty = draw({ grid: ["A.B", "..."] });
  const own = draw({ grid: ["A#B", "..."] });
  const gray = draw({
    grid: ["A#B", "..."],
    squares: { "1": { suggested: true } },
  });

  it("INV-S7: are one value, so a merge never takes one from each side", () => {
    expect(diff(empty, gray)).toEqual([
      {
        path: "sq/0/1/kind",
        before: '"open"',
        after: '{"kind":"block","suggested":true}',
      },
    ]);
    for (const [mine, theirs] of [
      [own, gray],
      [gray, own],
    ] as const)
      expect(merge(empty, mine, theirs)).toEqual({ status: "clash" });
    // One side kept it, the other took it out.
    expect(merge(gray, own, empty)).toEqual({ status: "clash" });
  });

  it("INV-S7: a puzzle of schema 1 takes in what a newer Crossy did to it", () => {
    const old = { ...empty, schemaVersion: 1 as const };
    const titled = apply(old, { type: "setMeta", meta: { title: "T" } });
    expect(merge(old, titled, gray)).toEqual({
      status: "merged",
      document: { ...gray, meta: { ...gray.meta, title: "T" } },
    });
  });
});
