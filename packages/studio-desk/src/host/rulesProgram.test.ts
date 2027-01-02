// The rules as an app asks for them. What each rule answers is packages/studio's to test.
import { describe, expect, it } from "vitest";
import { canonical } from "@crossy/studio";
import { drawn } from "../testing";
import { createRulesProgram } from "./rulesProgram";
import type { Question } from "./rulesProgram";

const ask = (question: Question): unknown =>
  JSON.parse(createRulesProgram().ask(JSON.stringify(question)));
const document = drawn(["CAT", "O#E", "TEN"], { themeEntries: ["cat"] });

describe("rules asked for as text", () => {
  it("answers a command with the document after it", () => {
    const after = ask({
      ask: "apply",
      document,
      commands: [{ type: "clear", squares: [0] }],
    });
    expect(after).toMatchObject({ grid: { rows: 3, cols: 3 } });
    expect(canonical(after)).not.toBe(canonical(document));
  });

  it("writes a view's sets as lists, its maps as objects, and asks the partners of every square", () => {
    expect(ask({ ask: "derive", document })).toMatchObject({
      entries: [{ letters: "CAT" }, {}, {}, {}],
      slices: {
        pattern: { blocks: [4] },
        numbers: { 0: 1, 2: 2, 6: 3 },
        letters: { 0: "C" },
        partners: Array.from({ length: 9 }, () => []),
      },
    });
  });

  it("leaves out a field that is not there", () => {
    const cleared = ask({ ask: "check", document }) as { code: string }[];
    expect(cleared.map(({ code }) => code)).toEqual([
      "CLUE_MISSING",
      "TITLE_MISSING",
    ]);
    expect(cleared[1]).toEqual({ code: "TITLE_MISSING" });
  });

  it("throws for a puzzle that cannot be published, as the rule does", () => {
    expect(() => ask({ ask: "compile", document })).toThrow("not publishable");
  });
});
