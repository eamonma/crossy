import { describe, expect, it } from "vitest";
import { forgetSeen, lastSeen, saw } from "./seen";

function store(): Storage {
  const kept = new Map<string, string>();
  return {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  } as unknown as Storage;
}
const [A, B] = ["2026-12-20T20:00:00.000Z", "2026-12-28T20:00:00.000Z"];

describe("what this browser remembers of a crew's puzzles", () => {
  it("is for one account and one crew", () => {
    const on = store();
    expect(lastSeen("maya", "c1", on)).toBeNull();
    saw("maya", "c1", A, on);
    saw("maya", "c2", B, on);
    expect(lastSeen("maya", "c1", on)).toBe(Date.parse(A));
    expect(lastSeen("maya", "c2", on)).toBe(Date.parse(B));
    expect(lastSeen("theo", "c1", on)).toBeNull();
  });

  it("never goes back, when the newest is taken out of the crew", () => {
    const on = store();
    saw("maya", "c1", B, on);
    saw("maya", "c1", A, on);
    expect(lastSeen("maya", "c1", on)).toBe(Date.parse(B));
  });

  it("goes with the account", () => {
    const on = store();
    saw("maya", "c1", A, on);
    saw("theo", "c1", A, on);
    forgetSeen("maya", on);
    expect(lastSeen("maya", "c1", on)).toBeNull();
    expect(lastSeen("theo", "c1", on)).not.toBeNull();
  });

  it("reads what it cannot make out as nothing, and a browser that cannot remember is no trouble", () => {
    const on = store();
    for (const odd of ["{", "null", "[]", '{"c1":"when"}', '{"c1":4}']) {
      on.setItem("crossy.crew.seen.maya", odd);
      expect(lastSeen("maya", "c1", on)).toBeNull();
      saw("maya", "c1", A, on);
      expect(lastSeen("maya", "c1", on)).toBe(Date.parse(A));
    }
    const full = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("full");
      },
    } as unknown as Storage;
    expect(lastSeen("maya", "c1", full)).toBeNull();
    expect(() => saw("maya", "c1", A, full)).not.toThrow();
  });
});
