import { describe, expect, it } from "vitest";
import { readSoundPref, writeSoundPref } from "./soundPref";

function storage(): Pick<Storage, "getItem" | "setItem"> {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
  };
}

describe("the party screen's sound choice", () => {
  it("remembers the choice; a TV that never chose starts with sound on", () => {
    const s = storage();
    expect(readSoundPref(s)).toBe(true);
    writeSoundPref(false, s);
    expect(readSoundPref(s)).toBe(false);
    writeSoundPref(true, s);
    expect(readSoundPref(s)).toBe(true);
  });

  it("a storage that refuses (private mode, a locked-down TV) is sound on, and never throws", () => {
    const refuses = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    expect(readSoundPref(refuses)).toBe(true);
    expect(() => writeSoundPref(false, refuses)).not.toThrow();
    expect(readSoundPref(undefined)).toBe(true);
  });
});
