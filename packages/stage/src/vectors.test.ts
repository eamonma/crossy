// Every case of vectors/stage (PROTOCOL.md section 12, "A show").
import type { Show } from "@crossy/protocol/stage";
import { describe, expect, it } from "vitest";
import { lengthOf, readShow, sceneAt, soundsOf, stillOf } from "./index";
import { byName, casesOf, expectLike } from "./vectors.test-util";

describe("vectors/stage/reading.json", () => {
  for (const { name, given, then } of casesOf<unknown, Show | null>("reading"))
    it(name, () => {
      expect(readShow(given)).toEqual(then);
      expect(readShow(readShow(given))).toEqual(then);
    });
});

describe("vectors/stage/scenes.json", () => {
  for (const { name, given, then } of casesOf<
    { rows: string[]; show: unknown },
    { length: number; still: number; at: { ms: number }[] }
  >("scenes"))
    it(name, () => {
      const show = readShow(given.show)!;
      expect(lengthOf(show)).toBe(then.length);
      expect(stillOf(show)).toBe(then.still);
      for (const { ms, ...wanted } of then.at)
        expectLike(
          byName(sceneAt(show, given.rows, ms)),
          wanted,
          `at ${ms} ms`,
        );
    });
});

describe("vectors/stage/sounds.json", () => {
  for (const { name, given, then } of casesOf<unknown, unknown>("sounds"))
    it(name, () => expectLike(soundsOf(readShow(given)!), then));
});
