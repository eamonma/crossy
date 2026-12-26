// The card says a personality in the vector's own words, for every kind the rules can give.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { personalityNameOf } from "./personalityNames";

const vectors = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../vectors/endgame/personalities",
);
const read = <T>(file: string): T =>
  JSON.parse(readFileSync(resolve(vectors, file), "utf8")) as T;
const { kinds } = read<{ kinds: Record<string, { name: string }> }>(
  "keys.json",
);
const { personalities } = read<{ personalities: Record<string, string> }>(
  "names.json",
);

describe("personalityNameOf (vectors/endgame/personalities/names.json)", () => {
  it.each(Object.entries(kinds))("%s", (kind, { name }) => {
    expect(personalityNameOf(name)).toBe(personalities[kind]);
  });

  it("a key it does not know is null, a line's key and a prototype's among them", () => {
    for (const key of ["wanderer.line", "stargazer.name", "constructor", ""])
      expect(personalityNameOf(key)).toBeNull();
  });
});
