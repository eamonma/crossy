// The stored navigation prefs resolve against the web defaults: an unset browser gets the
// defaults for its device, a stored value wins, and junk falls back. Backspace into previous
// word follows the NYT player: on when the primary pointer is coarse (touch), off otherwise
// (design/settings/UX.md, "Solving"). The device is read here, in the client store, never in
// the engine (INV-9).
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DEFAULT_NAV_PREFS } from "../input/prefs";
import {
  NavPrefsProvider,
  readStoredNavPrefs,
  useNavPrefs,
} from "./useNavPrefs";

const BACKSPACE_KEY = "crossy:nav:backspace-into-previous-word";
const SPACE_KEY = "crossy:nav:space";

/** A browser with these stored entries. `pointer` sets what `(pointer: coarse)` answers; "none"
 *  leaves matchMedia out entirely. Returns the writes setItem received, in order. */
function stubWindow(
  entries: Record<string, string>,
  pointer: "coarse" | "fine" | "none" = "fine",
): [string, string][] {
  const writes: [string, string][] = [];
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => entries[key] ?? null,
      setItem: (key: string, value: string) => {
        writes.push([key, value]);
      },
    },
    ...(pointer === "none"
      ? {}
      : {
          matchMedia: (query: string) => ({
            matches: query === "(pointer: coarse)" && pointer === "coarse",
          }),
        }),
  });
  return writes;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("readStoredNavPrefs", () => {
  it("an unset browser with a fine pointer reads the web defaults, backspace into previous word off", () => {
    stubWindow({}, "fine");
    expect(readStoredNavPrefs()).toEqual(DEFAULT_NAV_PREFS);
    expect(DEFAULT_NAV_PREFS.backspaceIntoPreviousWord).toBe(false);
  });

  it("an unset browser with a coarse pointer defaults backspace into previous word on", () => {
    stubWindow({}, "coarse");
    expect(readStoredNavPrefs()).toEqual({
      ...DEFAULT_NAV_PREFS,
      backspaceIntoPreviousWord: true,
    });
  });

  it("without matchMedia the pointer counts as fine: backspace off", () => {
    stubWindow({}, "none");
    expect(readStoredNavPrefs().backspaceIntoPreviousWord).toBe(false);
  });

  it("a stored off wins over the touch default", () => {
    stubWindow({ [BACKSPACE_KEY]: "0" }, "coarse");
    expect(readStoredNavPrefs().backspaceIntoPreviousWord).toBe(false);
  });

  it("a stored on wins over the desktop default", () => {
    stubWindow({ [BACKSPACE_KEY]: "1" }, "fine");
    expect(readStoredNavPrefs().backspaceIntoPreviousWord).toBe(true);
  });

  it("stored values win over the defaults", () => {
    stubWindow({
      "crossy:nav:skip-filled": "0",
      "crossy:nav:end-of-word": "next-clue",
      [BACKSPACE_KEY]: "1",
    });
    expect(readStoredNavPrefs()).toEqual({
      skipFilledInWord: false,
      endOfWord: "next-clue",
      backspaceIntoPreviousWord: true,
      space: "clear-and-advance",
      skipFinishedClues: true,
      makeRoom: true,
    });
  });

  it("Space defaults to clear and advance on every device; a stored switch-direction wins, junk keeps the default", () => {
    stubWindow({}, "coarse");
    expect(readStoredNavPrefs().space).toBe("clear-and-advance");
    stubWindow({ [SPACE_KEY]: "switch-direction" }, "fine");
    expect(readStoredNavPrefs().space).toBe("switch-direction");
    stubWindow({ [SPACE_KEY]: "toggle" }, "fine");
    expect(readStoredNavPrefs().space).toBe("clear-and-advance");
  });

  it("an unrecognized stored value keeps the device default", () => {
    stubWindow({ [BACKSPACE_KEY]: "yes" }, "fine");
    expect(readStoredNavPrefs().backspaceIntoPreviousWord).toBe(false);
    stubWindow({ [BACKSPACE_KEY]: "yes" }, "coarse");
    expect(readStoredNavPrefs().backspaceIntoPreviousWord).toBe(true);
  });
});

describe("Skip finished clues (owner ruling 2026-12-19)", () => {
  it("defaults on for every device; a stored 0 turns it off, junk keeps the default", () => {
    stubWindow({}, "coarse");
    expect(readStoredNavPrefs().skipFinishedClues).toBe(true);
    stubWindow({}, "fine");
    expect(readStoredNavPrefs().skipFinishedClues).toBe(true);
    stubWindow({ "crossy:nav:skip-finished-clues": "0" }, "fine");
    expect(readStoredNavPrefs().skipFinishedClues).toBe(false);
    stubWindow({ "crossy:nav:skip-finished-clues": "maybe" }, "fine");
    expect(readStoredNavPrefs().skipFinishedClues).toBe(true);
  });
});

describe("Make room for cross-references (design/solve/SALIENCE.md Y4)", () => {
  it("defaults on for every device; a stored 0 turns it off, junk keeps the default", () => {
    for (const pointer of ["coarse", "fine"] as const) {
      stubWindow({}, pointer);
      expect(readStoredNavPrefs().makeRoom).toBe(true);
    }
    stubWindow({ "crossy:nav:make-room": "0" }, "fine");
    expect(readStoredNavPrefs().makeRoom).toBe(false);
    stubWindow({ "crossy:nav:make-room": "maybe" }, "fine");
    expect(readStoredNavPrefs().makeRoom).toBe(true);
  });
});

describe("setBackspaceIntoPreviousWord", () => {
  it("persists the choice under its key, so the next load reads it back", () => {
    const writes = stubWindow({}, "coarse");
    const setters: ((on: boolean) => void)[] = [];
    function Probe() {
      setters.push(useNavPrefs().setBackspaceIntoPreviousWord);
      return null;
    }
    renderToStaticMarkup(
      createElement(NavPrefsProvider, null, createElement(Probe)),
    );
    const set = setters[0];
    expect(set).toBeDefined();
    set?.(false);
    set?.(true);
    expect(writes).toEqual([
      [BACKSPACE_KEY, "0"],
      [BACKSPACE_KEY, "1"],
    ]);
  });
});

describe("setSpace", () => {
  it("persists the choice under its key, so the next load reads it back", () => {
    const writes = stubWindow({}, "fine");
    const setters: ((
      value: "clear-and-advance" | "switch-direction",
    ) => void)[] = [];
    function Probe() {
      setters.push(useNavPrefs().setSpace);
      return null;
    }
    renderToStaticMarkup(
      createElement(NavPrefsProvider, null, createElement(Probe)),
    );
    setters[0]?.("switch-direction");
    setters[0]?.("clear-and-advance");
    expect(writes).toEqual([
      [SPACE_KEY, "switch-direction"],
      [SPACE_KEY, "clear-and-advance"],
    ]);
  });
});
