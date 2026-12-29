// How long the line about an ask stays (design/solve/ASKING.md A25): whole, small, opened again and gone.
import { describe, expect, it } from "vitest";
import {
  arrivedOn,
  heard,
  keptTo,
  NO_LINE,
  opened,
  settled,
  touched,
  wentTo,
} from "./lineStays";
import type { AskLineState } from "./lineStays";

const said = ({ keys, small }: AskLineState) =>
  keys.length === 0 ? "gone" : `${small ? "small" : "whole"} ${keys.join(" ")}`;

describe("A25 how long the line stays", () => {
  const one = heard(NO_LINE, "a");

  it("A25: a key in the first 5 seconds leaves it whole, and the next one after them shrinks it", () => {
    expect(said(one)).toBe("whole a");
    expect(said(touched(one, null))).toBe("whole a");
    expect(said(settled(one))).toBe("whole a");
    expect(said(touched(settled(one), null))).toBe("small a");
  });

  it("A25: opened again it is whole, and the next key shrinks it at once", () => {
    const again = opened(touched(settled(one), null));
    expect(said(again)).toBe("whole a");
    expect(said(touched(again, null))).toBe("small a");
  });

  it("A25: another clue is a whole line of its own, and the two are one small thing, the latest first", () => {
    const small = touched(settled(one), null);
    const two = heard(small, "b");
    expect(said(two)).toBe("whole b a");
    expect(said(touched(two, null))).toBe("whole b a");
    expect(said(touched(settled(two), null))).toBe("small b a");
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
    expect(said(arrivedOn(settled(two), "b"))).toBe("small a");
    expect(said(arrivedOn(touched(settled(two), null), "a"))).toBe("small b");
  });

  it("A25: somebody who has been on the clue in the first 5 seconds still has them to read it", () => {
    const been = arrivedOn(one, "a");
    expect(said(been)).toBe("whole a");
    expect(said(touched(settled(been), null))).toBe("gone");
  });

  it("A25: one about the clue they are on never shrinks to a second mark of it", () => {
    expect(said(touched(settled(one), "a"))).toBe("gone");
    // Asked about again since they were on it, it is new.
    const anew = heard(arrivedOn(one, "a"), "a");
    expect(said(touched(settled(anew), null))).toBe("small a");
  });
});
