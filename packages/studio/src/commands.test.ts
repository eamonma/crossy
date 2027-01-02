// vectors/studio/commands.json, and the laws every command keeps.
import { describe, expect, it } from "vitest";
import { apply, diff, validate } from "./index";
import type { Command } from "./index";
import {
  draw,
  expectOutcome,
  readVectors,
  type Drawn,
  type Outcome,
} from "./testing";

interface CommandCase {
  readonly name: string;
  readonly given: Drawn;
  readonly when: readonly Command[];
  readonly then: Outcome & {
    /** The commands gave the same document back. */
    readonly unchanged?: true;
    /** The addresses that changed, in order. */
    readonly changes?: readonly string[];
  };
}

for (const file of ["commands.json", "files/commands.json"])
  describe(`vectors/studio/${file}`, () => {
    for (const c of readVectors<CommandCase>(file))
      it(c.name, () => {
        const { then } = c;
        const before = draw(c.given);
        expect(validate(before), "given is a sound document").toEqual([]);
        const frozen = JSON.stringify(before);
        const after = c.when.reduce(apply, before);
        expect(validate(after), "INV-S4").toEqual([]);
        expect(JSON.stringify(before), "INV-S4: given is not touched").toBe(
          frozen,
        );
        if (then.unchanged) expect(after).toBe(before);
        else expect(after).not.toBe(before);
        expectOutcome(after, then);
        if (then.changes)
          expect(diff(before, after).map(({ path }) => path)).toEqual(
            then.changes,
          );
      });
  });
