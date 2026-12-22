// vectors/studio/commands.json, and the laws every command keeps.
import { describe, expect, it } from "vitest";
import type { StudioDocument } from "@crossy/protocol/studio";
import { apply, diff, validate } from "./index";
import type { Command } from "./index";
import { draw, drawing, readVectors, type Drawn } from "./testing";

interface CommandCase {
  readonly name: string;
  readonly given: Drawn;
  readonly when: readonly Command[];
  readonly then: {
    /** The commands gave the same document back. */
    readonly unchanged?: true;
    /** The addresses that changed, in order. */
    readonly changes?: readonly string[];
    readonly grid?: readonly string[];
    readonly squares?: Readonly<Record<string, object>>;
    readonly answers?: StudioDocument["answers"];
    readonly meta?: object;
    readonly rules?: object;
    readonly autofill?: object;
    readonly notes?: null;
  };
}

describe("vectors/studio/commands.json", () => {
  for (const c of readVectors<CommandCase>("commands.json"))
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
      if (then.grid) expect(drawing(after)).toEqual(then.grid);
      for (const [i, square] of Object.entries(then.squares ?? {}))
        expect(after.grid.squares[Number(i)], `square ${i}`).toEqual(square);
      if (then.answers) expect(after.answers).toEqual(then.answers);
      if (then.meta) expect(after.meta).toEqual(then.meta);
      if (then.rules) expect(after.rules).toMatchObject(then.rules);
      for (const [key, value] of Object.entries(then.autofill ?? {}))
        expect(after.autofill).toHaveProperty(key, value);
      if (then.notes === null) expect(after).not.toHaveProperty("notes");
      if (then.changes)
        expect(diff(before, after).map(({ path }) => path)).toEqual(
          then.changes,
        );
    });
});
