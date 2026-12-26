import { describe, expect, it } from "vitest";
import { readSound, writeSound } from "./sound";

function store() {
  const held = new Map<string, string>();
  return {
    getItem: (key: string) => held.get(key) ?? null,
    setItem: (key: string, value: string) => void held.set(key, value),
  };
}

describe("sound", () => {
  it("is off until asked for, and then remembered in this browser", () => {
    const here = store();
    expect(readSound(here)).toBe(false);
    writeSound(true, here);
    expect(readSound(here)).toBe(true);
    writeSound(false, here);
    expect(readSound(here)).toBe(false);
  });

  it("stays off where the browser cannot remember", () => {
    const shut = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readSound(shut)).toBe(false);
    expect(() => writeSound(true, shut)).not.toThrow();
  });
});
