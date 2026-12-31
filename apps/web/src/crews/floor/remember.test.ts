import { describe, expect, it } from "vitest";
import {
  isNewToMonths,
  monthSeen,
  rimShown,
  rimTurned,
  showsRim,
} from "./remember";

function store() {
  const held = new Map<string, string>();
  return {
    getItem: (key: string) => held.get(key) ?? null,
    setItem: (key: string, value: string) => void held.set(key, value),
  };
}

describe("that the rim turns", () => {
  it("is shown once, and then no more", () => {
    const here = store();
    expect(showsRim(here)).toBe(true);
    rimShown(here);
    expect(showsRim(here)).toBe(false);
  });
  it("is not shown again to somebody who has turned it", () => {
    const here = store();
    rimTurned(here);
    expect(showsRim(here)).toBe(false);
  });
  it("is not shown where nothing can be remembered", () => {
    const shut = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(showsRim(shut)).toBe(false);
    expect(() => rimShown(shut)).not.toThrow();
  });
});

describe("that a slow hand shows a month", () => {
  it("is new until one has been seen, whatever is known of the rim", () => {
    const here = store();
    rimTurned(here);
    expect(isNewToMonths(here)).toBe(true);
    monthSeen(here);
    expect(isNewToMonths(here)).toBe(false);
  });
});
