import { afterEach, describe, expect, it, vi } from "vitest";
import { faultOf, note } from "./log";

afterEach(() => vi.restoreAllMocks());

describe("what is logged", () => {
  it("INV-S11: is a name and facts, in one line", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    note("step", { ask: "a1", step: "grid", ms: 4012 });
    expect(log.mock.calls).toEqual([["slop step ask=a1 step=grid ms=4012"]]);
  });

  it("INV-S11: of a fault says its kind, its code and where, and never its message", () => {
    const error = Object.assign(new TypeError("a word: PIGEON"), {
      code: "23514",
      detail: "Failing row contains (PIGEON)",
      cause: new Error("PIGEON"),
    });
    expect(faultOf(error)).toMatch(/^TypeError 23514\n\s+at .*log\.test\.ts/);
    expect(faultOf(error)).not.toContain("PIGEON");
    expect(faultOf("PIGEON")).toBe("not an Error");
    // A message of several lines puts its own among the frames.
    expect(faultOf(new Error("one\n    at PIGEON\nPIGEON"))).not.toContain(
      "PIGEON",
    );
    expect(faultOf(Object.assign(new Error(""), { code: "two PIGEON" })))
      .not //
      .toContain("PIGEON");
  });
});
