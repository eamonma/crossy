// The endgame's opt-in: dark by default, on only for a browser that asked.
import { describe, expect, it } from "vitest";
import { endgameOptIn } from "./optIn";
import type { FlagStorage } from "./optIn";

function memory(initial: string | null = null): FlagStorage & {
  value: string | null;
} {
  const store = {
    value: initial,
    get: () => store.value,
    set: (value: string | null) => {
      store.value = value;
    },
  };
  return store;
}

const p = (search: string): URLSearchParams => new URLSearchParams(search);

describe("endgameOptIn", () => {
  it("is off by default: no parameter and nothing stored", () => {
    const storage = memory();
    expect(endgameOptIn(p(""), storage)).toBe(false);
    expect(storage.value).toBeNull();
  });

  it("?endgame=1 opts in and is remembered without the parameter", () => {
    const storage = memory();
    expect(endgameOptIn(p("?endgame=1"), storage)).toBe(true);
    expect(endgameOptIn(p(""), storage)).toBe(true);
    expect(endgameOptIn(p("?code=ABC"), storage)).toBe(true);
  });

  it("?endgame=0 opts out again and forgets", () => {
    const storage = memory("1");
    expect(endgameOptIn(p("?endgame=0"), storage)).toBe(false);
    expect(storage.value).toBeNull();
    expect(endgameOptIn(p(""), storage)).toBe(false);
  });

  it("a bare ?endgame opts in", () => {
    expect(endgameOptIn(p("?endgame"), memory())).toBe(true);
  });

  it("only its own stored value counts", () => {
    expect(endgameOptIn(p(""), memory("yes"))).toBe(false);
    expect(endgameOptIn(p(""), memory("0"))).toBe(false);
  });

  it("other parameters never opt anyone in", () => {
    expect(endgameOptIn(p("?party=1&demo=1&token=t"), memory())).toBe(false);
  });
});
