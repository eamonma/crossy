import { describe, expect, it } from "vitest";
import { readPrinted } from "./claudePrint";
import { readOptions, Unusable } from "./options";

const ENV = { SLOP_MODEL: "big", SLOP_SMALL_MODEL: "little" };
const AT = { cwd: "/home/me/elsewhere", repository: "/home/me/crossy" };
const read = (more: string[] = [], env: Record<string, string> = ENV) =>
  readOptions(
    ["ham law", "--size", "9", "--level", "easy", "--out", "made", ...more],
    env,
    AT,
  );

describe("what the command was asked for", () => {
  it("is read, with a folder that is found from where it was typed", () => {
    expect(read()).toMatchObject({
      asked: { words: "ham law", size: 9, level: "easy" },
      out: "/home/me/elsewhere/made",
      models: { main: "big", small: "little" },
      until: "compile",
    });
  });
  it("stops when either model is not named, and says which", () => {
    expect(() => read([], { SLOP_SMALL_MODEL: "little" })).toThrow(
      /^SLOP_MODEL is not set/,
    );
    expect(() => read([], { SLOP_MODEL: "big" })).toThrow(
      /^SLOP_SMALL_MODEL is not set/,
    );
  });
  it("INV-6: never writes an answer into the repository", () => {
    for (const out of [
      "/home/me/crossy",
      "/home/me/crossy/made",
      "../crossy/made",
    ])
      expect(() => read(["--out", out])).toThrow(Unusable);
    expect(read(["--out", "/home/me/crossy-made"]).out).toBe(
      "/home/me/crossy-made",
    );
  });
  it("turns away a size, a level or words that Slop does not take", () => {
    expect(() => read(["--size", "11"])).toThrow(/9, 15/);
    expect(() => read(["--level", "evil"])).toThrow(/easy, medium, hard/);
    expect(() =>
      readOptions(
        ["ok", "--size", "9", "--level", "easy", "--out", "x"],
        ENV,
        AT,
      ),
    ).toThrow(/short/);
  });
});

describe("what `claude -p` printed", () => {
  const said = {
    result: '{"a":1}',
    stop_reason: "end_turn",
    total_cost_usd: 0.02,
    usage: {
      input_tokens: 2,
      cache_creation_input_tokens: 500,
      cache_read_input_tokens: 40,
      output_tokens: 9,
    },
  };
  it("is a reply with its tokens and price", () => {
    expect(readPrinted(JSON.stringify(said))).toEqual({
      ended: "done",
      text: '{"a":1}',
      tokensIn: 542,
      tokensCached: 40,
      tokensOut: 9,
      usd: 0.02,
    });
  });
  it("a refusal is one, and an error, a cut or nonsense is worth another try", () => {
    const ended = (more: object) =>
      readPrinted(JSON.stringify({ ...said, ...more })).ended;
    expect(ended({ stop_reason: "refusal", result: "" })).toBe("refused");
    expect(ended({ is_error: true })).toBe("dropped");
    expect(ended({ stop_reason: "max_tokens" })).toBe("dropped");
    expect(readPrinted("Killed").ended).toBe("dropped");
  });
});
