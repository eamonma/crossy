// vectors/endgame/personalities/tonight.json. Its times are wall clocks with no zone, which is how
// Date reads a time with no offset, so the cases hold wherever they run.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { isTonight } from "./tonight";

const { cases } = JSON.parse(
  readFileSync(
    resolve(
      dirname(fileURLToPath(import.meta.url)),
      "../../../../../vectors/endgame/personalities/tonight.json",
    ),
    "utf8",
  ),
) as {
  cases: {
    name: string;
    given: { finishedAt: string | null; now: string };
    then: "yours" | "yoursAnyTime";
  }[];
};

describe("vectors/endgame/personalities/tonight.json", () => {
  it.each(cases)("$name", ({ given, then }) => {
    expect(isTonight(given.finishedAt, new Date(given.now))).toBe(
      then === "yours",
    );
  });
});

it("a finish time that cannot be read is never tonight", () => {
  expect(isTonight("soon", new Date())).toBe(false);
});
