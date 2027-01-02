// What Slop tells the model, word for word. Its puzzles and endings were tuned on these texts, so a change to one is
// made on purpose, tried on real puzzles, and seen here. Nothing that moves a sentence to another file may change them.
import { describe, expect, it } from "vitest";
import { DIRECT, IDEAS } from "./ending/prompts";
import { PICK, wordsSystem } from "./prompts";

describe("what the model is told", () => {
  it.each([
    ["words-9", wordsSystem(9)],
    ["words-15", wordsSystem(15)],
    ["pick", PICK],
    ["ending-ideas", IDEAS],
    ["ending-direct", DIRECT],
  ])("is the same, word for word: %s", async (name, text) => {
    await expect(text).toMatchFileSnapshot(`./golden/${name}.txt`);
  });
});
