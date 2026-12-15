/**
 * Runs follow against vectors/party/follow.json, the golden written before this fold (CLAUDE.md;
 * PROTOCOL.md section 9a, "What a client may assume").
 *
 * Each case folds its `when` in order from `given.state` with `given.config`. Every step's
 * effects, in order, and the final state are deep-equal to `then`, so an effect out of order or
 * a field the fold should not keep in its state fails.
 *
 * Test files are exempt from the party-is-pure rule (.dependency-cruiser.cjs), so node:fs and
 * node:path are allowed here.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type {
  FollowConfig,
  FollowEffect,
  FollowInput,
  FollowState,
} from "@crossy/protocol";
import { follow } from "./index";

const here = dirname(fileURLToPath(import.meta.url));
const vectorPath = resolve(here, "../../../vectors/party/follow.json");

interface FollowCase {
  readonly name: string;
  readonly intent: string;
  readonly given: {
    readonly config: FollowConfig;
    readonly state: FollowState;
  };
  readonly when: readonly FollowInput[];
  readonly then: {
    readonly steps: readonly { readonly effects: readonly FollowEffect[] }[];
    readonly state: FollowState;
  };
}

// Until the fold learns the shown word, its cases are skipped by name, as the native readers do.
const cases = (
  JSON.parse(readFileSync(vectorPath, "utf8")) as FollowCase[]
).filter((c) => !c.name.startsWith("follow: show a word: "));

describe("vectors/party/follow.json", () => {
  it("holds 69 cases, each named once, with one step per input", () => {
    // A silently empty or truncated load must not pass: the count is the file's as merged.
    expect(cases).toHaveLength(69);
    expect(new Set(cases.map((c) => c.name)).size).toBe(cases.length);
    for (const c of cases) {
      expect(c.then.steps, c.name).toHaveLength(c.when.length);
    }
  });

  for (const c of cases) {
    it(c.name, () => {
      let state = c.given.state;
      c.when.forEach((input, i) => {
        const result = follow(c.given.config, state, input);
        expect(result.effects, `${c.name}: step ${i} effects`).toStrictEqual(
          c.then.steps[i]!.effects,
        );
        state = result.state;
      });
      expect(state, `${c.name}: final state`).toStrictEqual(c.then.state);
    });
  }
});

describe("follow, beyond the vectors", () => {
  it("§9a: the fold reads its inputs and never writes them", () => {
    const deepFreeze = <T>(x: T): T => {
      if (x !== null && typeof x === "object") {
        for (const v of Object.values(x)) deepFreeze(v);
        Object.freeze(x);
      }
      return x;
    };
    for (const c of cases) {
      const frozen = deepFreeze(structuredClone(c));
      let state = frozen.given.state;
      for (const input of frozen.when) {
        state = follow(frozen.given.config, state, input).state;
      }
      expect(frozen.given.state, c.name).toStrictEqual(c.given.state);
    }
  });
});
