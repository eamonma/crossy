import { afterEach, describe, expect, it, vi } from "vitest";
import { hasLooked, setLooked } from "./looked";

afterEach(() => vi.unstubAllGlobals());

describe("a look round is taken once for each room in a tab", () => {
  it("is remembered across a reload, room by room", async () => {
    const kept = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
    });
    expect(hasLooked("a")).toBe(false);
    setLooked("a");
    vi.resetModules();
    const reloaded = await import("./looked");
    expect(reloaded.hasLooked("a")).toBe(true);
    expect(reloaded.hasLooked("b")).toBe(false);
  });

  it("holds for as long as the page is open where nothing may be stored", () => {
    const refuse = () => {
      throw new Error("denied");
    };
    vi.stubGlobal("sessionStorage", { getItem: refuse, setItem: refuse });
    expect(hasLooked("c")).toBe(false);
    setLooked("c");
    expect(hasLooked("c")).toBe(true);
  });
});
