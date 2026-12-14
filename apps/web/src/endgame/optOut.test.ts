// The endgame's opt-out: on by default, off only for a browser that asked (iOS's EndgameOptOut).
import { describe, expect, it } from "vitest";
import { endgameOptedOut } from "./optOut";
import type { FlagStorage } from "./optOut";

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

describe("endgameOptedOut", () => {
  it("is on by default: no parameter and nothing stored", () => {
    const storage = memory();
    expect(endgameOptedOut(p(""), storage)).toBe(false);
    expect(storage.value).toBeNull();
  });

  it("?endgame=0 opts out and is remembered without the parameter", () => {
    const storage = memory();
    expect(endgameOptedOut(p("?endgame=0"), storage)).toBe(true);
    expect(endgameOptedOut(p(""), storage)).toBe(true);
    expect(endgameOptedOut(p("?code=ABC"), storage)).toBe(true);
  });

  it("?endgame=1 clears the opt-out and forgets it", () => {
    const storage = memory("1");
    expect(endgameOptedOut(p("?endgame=1"), storage)).toBe(false);
    expect(storage.value).toBeNull();
    expect(endgameOptedOut(p(""), storage)).toBe(false);
  });

  it("?endgame=1 on a browser that never opted out changes nothing", () => {
    const storage = memory();
    expect(endgameOptedOut(p("?endgame=1"), storage)).toBe(false);
    expect(storage.value).toBeNull();
  });

  it("any other value, a bare parameter included, changes nothing", () => {
    for (const search of [
      "?endgame",
      "?endgame=",
      "?endgame=yes",
      "?endgame=off",
    ]) {
      const out = memory("1");
      expect(endgameOptedOut(p(search), out), search).toBe(true);
      expect(out.value, search).toBe("1");
      const on = memory();
      expect(endgameOptedOut(p(search), on), search).toBe(false);
      expect(on.value, search).toBeNull();
    }
  });

  it("given twice, the last one counts", () => {
    expect(endgameOptedOut(p("?endgame=1&endgame=0"), memory())).toBe(true);
    expect(endgameOptedOut(p("?endgame=0&endgame=1"), memory("1"))).toBe(false);
  });

  it("only its own stored value counts", () => {
    expect(endgameOptedOut(p(""), memory("yes"))).toBe(false);
    expect(endgameOptedOut(p(""), memory("0"))).toBe(false);
  });

  it("other parameters never opt anyone out", () => {
    expect(endgameOptedOut(p("?party=1&demo=1&token=t"), memory())).toBe(false);
  });
});
