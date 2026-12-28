import { beforeEach, describe, expect, it } from "vitest";
import {
  forgetEndings,
  noteEnding,
  noteOngoing,
  readEnding,
  standing,
} from "./ending";

const AT = "2026-12-20T20:21:40.000Z";
const LATER = "2026-12-21T20:21:40.000Z";

beforeEach(forgetEndings);

describe("readEnding: what an answer says of a game's end (PROTOCOL.md section 12)", () => {
  it.each([
    [
      { completedAt: AT, abandonedAt: null },
      { status: "completed", at: AT },
    ],
    [
      { completedAt: null, abandonedAt: AT },
      { status: "abandoned", at: AT },
    ],
    [{ completedAt: null, abandonedAt: null }, "ongoing"],
  ])("%j", (answer, said) => {
    expect(readEnding(answer)).toEqual(said);
  });

  it("an older server says nothing, which is never ongoing", () => {
    expect(readEnding({})).toBeNull();
    expect(readEnding({ completedAt: null })).toBeNull();
    expect(readEnding({ completedAt: 3, abandonedAt: null })).toBeNull();
  });
});

describe("what the lists have said of a game", () => {
  it("nothing, of a game nobody has listed", () => {
    expect(standing("g1")).toBeNull();
  });

  it("an end is final, whatever an older list says after it (INV-4)", () => {
    noteEnding("g1", { completedAt: AT, abandonedAt: null });
    noteOngoing("g1");
    noteEnding("g1", { completedAt: null, abandonedAt: null });
    noteEnding("g1", { completedAt: null, abandonedAt: LATER });
    expect(standing("g1")).toEqual({ status: "completed", at: AT });
  });

  it("a game being played ends", () => {
    noteOngoing("g1");
    expect(standing("g1")).toBe("ongoing");
    noteEnding("g1", { completedAt: AT, abandonedAt: null });
    expect(standing("g1")).toEqual({ status: "completed", at: AT });
  });
});
