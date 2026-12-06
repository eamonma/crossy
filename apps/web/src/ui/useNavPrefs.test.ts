// The stored navigation prefs resolve against the web defaults: an unset browser gets
// DEFAULT_NAV_PREFS, a stored value wins, and junk falls back. Backspace into previous word is
// off by default on web (owner ruling 2026-12-05; design/settings/UX.md).
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_NAV_PREFS } from "../input/prefs";
import { readStoredNavPrefs } from "./useNavPrefs";

function stubStorage(entries: Record<string, string>): void {
  vi.stubGlobal("window", {
    localStorage: { getItem: (key: string) => entries[key] ?? null },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("readStoredNavPrefs", () => {
  it("an unset browser reads the web defaults, backspace into previous word off", () => {
    stubStorage({});
    expect(readStoredNavPrefs()).toEqual(DEFAULT_NAV_PREFS);
    expect(DEFAULT_NAV_PREFS.backspaceIntoPreviousWord).toBe(false);
  });

  it("stored values win over the defaults", () => {
    stubStorage({
      "crossy:nav:skip-filled": "0",
      "crossy:nav:end-of-word": "next-clue",
      "crossy:nav:backspace-into-previous-word": "1",
    });
    expect(readStoredNavPrefs()).toEqual({
      skipFilledInWord: false,
      endOfWord: "next-clue",
      backspaceIntoPreviousWord: true,
    });
  });

  it("an unrecognized stored value keeps the default", () => {
    stubStorage({ "crossy:nav:backspace-into-previous-word": "yes" });
    expect(readStoredNavPrefs().backspaceIntoPreviousWord).toBe(false);
  });
});
