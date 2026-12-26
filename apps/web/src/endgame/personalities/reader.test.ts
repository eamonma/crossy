// The personalities' words on the web (design/post-game/PERSONALITIES.md): the lookup table held to
// the contract (vectors/endgame/personalities/keys.json), every line the server can send said
// (lines.json), and someone this build cannot say whole left out with the rest standing.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  PERSONALITY_KEYS,
  readPersonalities,
  sayPersonalities,
} from "./reader";

const here = dirname(fileURLToPath(import.meta.url));
const vector = <T>(name: string): T =>
  JSON.parse(
    readFileSync(
      resolve(here, "../../../../../vectors/endgame/personalities", name),
      "utf8",
    ),
  ) as T;

const { keys } = vector<{
  keys: { key: string; args: Record<string, string> }[];
}>("keys.json");

const wanderer = (userId: string, over: object = {}) => ({
  userId,
  kind: "wanderer",
  name: { key: "wanderer.name", args: {} },
  line: {
    key: "wanderer.line",
    args: { part: { number: 14 }, count: { count: 15 } },
  },
  ...over,
});

it("the lookup table is keys.json, no key more or fewer", () => {
  expect(PERSONALITY_KEYS).toEqual(
    Object.fromEntries(keys.map(({ key, args }) => [key, args])),
  );
});

describe("every key is said", () => {
  it.each(keys)("$key", ({ key, args }) => {
    const value: Record<string, unknown> = {
      clue: { clue: { number: 34, direction: "across" } },
      count: { count: 7 },
      number: { number: 5 },
      numeral: { numeral: 7 },
    };
    const line = {
      key,
      args: Object.fromEntries(
        Object.entries(args).map(([name, type]) => [name, value[type]]),
      ),
    };
    const [said] = sayPersonalities(
      readPersonalities({ personalities: [wanderer("u1", { line })] }),
    );
    expect(said?.line).toBeTruthy();
    expect(said?.line).not.toMatch(/undefined|NaN|\{|\}/);
  });
});

it("says the name and the line, in the order sent", () => {
  const body = { personalities: [wanderer("u2"), wanderer("u1")] };
  expect(sayPersonalities(readPersonalities(body))).toEqual([
    {
      userId: "u2",
      name: "a wanderer",
      line: "Left squares in 14 of the grid’s 15 rows.",
    },
    {
      userId: "u1",
      name: "a wanderer",
      line: "Left squares in 14 of the grid’s 15 rows.",
    },
  ]);
});

it("leaves out someone it cannot say whole, and never words a kind", () => {
  const body = {
    personalities: [
      wanderer("u1", { name: { key: "stargazer.name", args: {} } }),
      wanderer("u2", {
        line: { key: "wanderer.line", args: { part: { number: 14 } } },
      }),
      wanderer("u3", { line: { key: "wanderer.lineAll", args: { x: 1 } } }),
      { kind: "wanderer" },
      null,
      wanderer("u4", { kind: "stargazer" }),
    ],
  };
  expect(
    sayPersonalities(readPersonalities(body)).map((p) => p.userId),
  ).toEqual(["u4"]);
});

it("an older server's body has none", () => {
  for (const body of [{}, { personalities: null }, null, { picks: [] }])
    expect(readPersonalities(body)).toEqual([]);
});
