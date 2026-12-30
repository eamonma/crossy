import { expect, test } from "vitest";
import { createOwnWords } from "./ownWords";

const memory = (start: Record<string, string> = {}) => {
  const kept = new Map(Object.entries(start));
  return {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  };
};

test("a word excluded for good is still excluded after a reload, until it is allowed", () => {
  const storage = memory();
  const words = createOwnWords(storage);
  words.exclude("TEMPO");
  words.exclude("ADIEU");
  words.exclude("TEMPO");
  expect(createOwnWords(storage).read()).toEqual({
    excluded: ["ADIEU", "TEMPO"],
    revision: 2,
  });
  words.allow("TEMPO");
  expect(createOwnWords(storage).read()).toEqual({
    excluded: ["ADIEU"],
    revision: 3,
  });
});

test("damaged or refused storage is no words, not an error", () => {
  const damaged = memory({ "crossy-studio-own-words": '{"excluded":[1,"x"]}' });
  expect(createOwnWords(damaged).read().excluded).toEqual([]);
  const refused = {
    getItem: () => {
      throw new Error("no");
    },
    setItem: () => {
      throw new Error("no");
    },
  };
  const words = createOwnWords(refused);
  words.exclude("TEMPO");
  expect(words.read().excluded).toEqual(["TEMPO"]);
});
