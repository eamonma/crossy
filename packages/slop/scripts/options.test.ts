import { describe, expect, it } from "vitest";
import { lastOf, readPrinted } from "./claudePrint";
import { readOptions, readStageOptions, Unusable } from "./options";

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

describe("what slop:stage was asked for", () => {
  const stage = (...args: string[]) =>
    readStageOptions(["ham law", ...args], { SLOP_MODEL: "big" }, AT);
  it("is read, and a folder stands for the work in it", () => {
    expect(stage("--from", "made", "--out", "ending")).toMatchObject({
      words: "ham law",
      kept: false,
      from: "/home/me/elsewhere/made/work.json",
      out: "/home/me/elsewhere/ending",
      model: "big",
    });
    expect(
      stage("--from", "a/work.json", "--kept", "--out", "b"),
    ).toMatchObject({ kept: true, from: "/home/me/elsewhere/a/work.json" });
  });
  it("INV-6: never writes an answer into the repository", () => {
    expect(() => stage("--from", "a", "--out", "/home/me/crossy/a")).toThrow(
      Unusable,
    );
  });
  it("says what is missing", () => {
    expect(() => stage("--out", "b")).toThrow(/--from/);
    expect(() =>
      readStageOptions(["a", "--from", "a", "--out", "b"], {}, AT),
    ).toThrow(/^SLOP_MODEL is not set/);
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
  it("is the last line of a stream, which is what takes a picture", () => {
    const line = JSON.stringify({ type: "result", ...said });
    expect(readPrinted(lastOf(`{"type":"system"}\n${line}\n`)).text).toBe(
      '{"a":1}',
    );
    expect(readPrinted(lastOf("Killed")).ended).toBe("dropped");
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
