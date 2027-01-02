// How long the line about an ask stays (design/solve/ASKING.md A25): whole, small, opened again and gone.
import { describe, expect, it } from "vitest";
import { heard, keptTo, NO_LINE, opened, touched, wentTo } from "./lineStays";
import type { AskLineState } from "./lineStays";

const said = ({ keys, small }: AskLineState) =>
  keys.length === 0 ? "gone" : `${small ? "small" : "whole"} ${keys.join(" ")}`;

describe("A25 how long the line stays", () => {
  const one = heard(NO_LINE, "a");

  it("A25, A27: whole until the first key, which shrinks it", () => {
    expect(said(one)).toBe("whole a");
    expect(said(touched(one, null))).toBe("small a");
  });

  it("A25: opened again it is whole, and the next key shrinks it", () => {
    const again = opened(touched(one, null));
    expect(said(again)).toBe("whole a");
    expect(said(touched(again, null))).toBe("small a");
  });

  it("A25: another clue is a whole line of its own, and the two are one small thing, the latest first", () => {
    const two = heard(touched(one, null), "b");
    expect(said(two)).toBe("whole b a");
    expect(said(touched(two, null))).toBe("small b a");
    expect(said(heard(two, "a"))).toBe("whole a b");
  });

  it("A25: it goes with the ask, and the next takes its place, small", () => {
    const two = heard(one, "b");
    expect(said(keptTo(two, (key) => key === "a"))).toBe("small a");
    expect(said(keptTo(two, (key) => key === "b"))).toBe("whole b");
    expect(said(keptTo(two, () => false))).toBe("gone");
    expect(keptTo(two, () => true)).toBe(two);
  });

  it("A25: having gone to the clue it is gone, by the line or by themselves", () => {
    const two = heard(one, "b");
    expect(said(wentTo(two, "b"))).toBe("small a");
    expect(said(wentTo(touched(two, null), "a"))).toBe("small b");
  });

  it("A25: one about the clue they are on never shrinks to a second mark of it", () => {
    expect(said(touched(one, "a"))).toBe("gone");
  });
});
