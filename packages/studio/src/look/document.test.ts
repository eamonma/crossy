// vectors/studio/look: how a dressed puzzle is saved, changed and merged, and what a device that knows nothing of looks
// does with one. They come before the code they pin.
import { describe, expect, it } from "vitest";
import type { Look, StudioDocument } from "@crossy/protocol/studio";
import { apply, canonical, diff, merge, patch, validate } from "../index";
import type { Command, Violation } from "../index";
import { draw, edited, expectOutcome, readVectors } from "../testing";
import type { Drawn, Edit, Outcome } from "../testing";

describe("vectors/studio/look/document.json", () => {
  interface Case {
    readonly name: string;
    readonly given: Drawn;
    readonly edit?: readonly Edit[];
    readonly then: readonly Violation[];
  }
  for (const c of readVectors<Case>("look/document.json"))
    it(c.name, () => {
      expect(validate(edited(draw(c.given), c.edit ?? []))).toEqual(c.then);
    });
});

describe("vectors/studio/look/commands.json", () => {
  interface Case {
    readonly name: string;
    readonly given: Drawn;
    readonly when: readonly Command[];
    readonly then: Outcome & {
      readonly unchanged?: true;
      readonly changes?: readonly string[];
    };
  }
  for (const c of readVectors<Case>("look/commands.json"))
    it(c.name, () => {
      const before = draw(c.given);
      expect(validate(before)).toEqual([]);
      const frozen = canonical(before);
      const after = c.when.reduce(apply, before);
      expect(validate(after), "INV-S4").toEqual([]);
      expect(canonical(before), "INV-S4: given is not touched").toBe(frozen);
      expect(after === before).toBe(c.then.unchanged === true);
      expectOutcome(after, c.then);
      const changes = diff(before, after);
      if (c.then.changes)
        expect(changes.map(({ path }) => path)).toEqual(c.then.changes);
      // INV-S5: one undo takes all of it back.
      expect(canonical(patch(after, changes, true))).toBe(frozen);
      expect(canonical(patch(before, changes))).toBe(canonical(after));
    });
});

describe("vectors/studio/look/merge.json", () => {
  interface Case {
    readonly name: string;
    readonly given: Drawn;
    readonly mine: readonly Command[];
    readonly theirs: readonly Command[];
    readonly then: { readonly status: "merged" | "clash" } & Outcome;
  }
  for (const c of readVectors<Case>("look/merge.json"))
    it(`INV-S7: ${c.name}`, () => {
      const base = draw(c.given);
      const mine = c.mine.reduce(apply, base);
      const theirs = c.theirs.reduce(apply, base);
      for (const merged of [
        merge(base, mine, theirs),
        merge(base, theirs, mine),
      ]) {
        expect(merged.status).toBe(c.then.status);
        if (merged.status === "clash") continue;
        expect(validate(merged.document)).toEqual([]);
        expectOutcome(merged.document, c.then);
      }
    });
});

describe("vectors/studio/look/kept.json", () => {
  interface Case {
    readonly name: string;
    readonly given: Drawn;
    readonly look?: Look;
    readonly when: readonly Command[];
    readonly theirs?: Look;
    readonly then: Outcome;
  }
  const dressed = (document: StudioDocument, look: Look | undefined) =>
    look === undefined ? document : { ...document, look };
  for (const c of readVectors<Case>("look/kept.json"))
    it(`INV-S15: ${c.name}`, () => {
      const base = dressed(draw(c.given), c.look);
      const mine = c.when.reduce(apply, base);
      expectOutcome(mine, { ...c.then, look: c.look ?? null });
      if (c.theirs === undefined) return;
      const merged = merge(base, mine, dressed(base, c.theirs));
      expect(merged.status).toBe("merged");
      if (merged.status === "merged")
        expectOutcome(merged.document, { ...c.then, look: c.theirs });
    });
});
