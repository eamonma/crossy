// Story's rows apart from any layout (goRows.ts): what each square of a go shows, and how a row
// steps back from the line. The phone's word view and the party TV's page both draw from these.
import { describe, expect, it } from "vitest";
import { QUIET, inkAt, squareFaces } from "./goRows";
import type { Mark } from "./wordStory";

describe("squareFaces", () => {
  const marks: Mark[] = [
    { k: "empty" },
    { k: "stands", letter: "A", correct: true, by: "bo" },
    { k: "typed", letter: "B", correct: true },
    { k: "typed", letter: "X", correct: false },
    { k: "erased", letter: "Q" },
    { k: "typed", letter: "STAR", correct: true },
  ];
  const faces = squareFaces(marks, "ada");

  it("a letter the go typed wears the typist's colour: a wash when right, a ring when wrong", () => {
    expect(faces[2]).toMatchObject({ letter: "B", owner: "ada", wash: true });
    expect(faces[2]?.ring).toBe(false);
    expect(faces[3]).toMatchObject({ letter: "X", owner: "ada", ring: true });
    expect(faces[3]?.wash).toBe(false);
  });

  it("a letter the go left alone wears its own writer's colour, and no wash or ring of the go's", () => {
    expect(faces[1]).toMatchObject({
      k: "stands",
      letter: "A",
      owner: "bo",
      right: "true",
      wash: false,
      ring: false,
    });
  });

  it("an empty square has no letter and no verdict; an erased one keeps its letter, struck, with none", () => {
    expect(faces[0]).toMatchObject({ letter: "", right: undefined });
    expect(faces[4]).toMatchObject({
      k: "erased",
      letter: "Q",
      right: undefined,
    });
  });

  it("a rebus is set long", () => {
    expect(faces[5]?.long).toBe(true);
    expect(faces[2]?.long).toBe(false);
  });
});

describe("inkAt", () => {
  it("is full on the line and steps back to QUIET past the fade, never further", () => {
    expect(inkAt(0, 40)).toBe(1);
    expect(inkAt(40, 40)).toBeCloseTo(QUIET);
    expect(inkAt(400, 40)).toBeCloseTo(QUIET);
  });

  it("eases between, the same either side of the line", () => {
    const mid = inkAt(20, 40);
    expect(mid).toBeLessThan(1);
    expect(mid).toBeGreaterThan(QUIET);
    expect(inkAt(-20, 40)).toBe(mid);
  });
});
