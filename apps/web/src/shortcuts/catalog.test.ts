// The shortcut catalog is the one list of every key the web answers to. These tests hold the
// handlers to it from both sides: every key a handler takes is listed (a probe over every key a
// keyboard can send), and every listed key is taken by its handler. A new key in a handler, or a
// listed key nobody handles, fails here.
import { HIDE_KEY, isHideKey } from "../solveLayout/SolveFrame";
import { describe, expect, it } from "vitest";
import type { Grid } from "@crossy/engine";
import { keyEffect } from "../input/actions";
import { openRebus } from "../input/rebus";
import { rebusKeyEffect } from "../input/rebusKeys";
import type { InputEnv } from "../input/actions";
import { REACTION_KEYS_IDLE, reactionKeyDown } from "../reactions/reactionKeys";
import { DEFAULT_RESOLVED_REACTION_SET } from "../reactions/reactionSet";
import { endgameKeyAction } from "../endgame/endgameKeyMap";
import { isCommandMenuKey } from "../commands/hotkey";
import { STEP_KEY } from "../around/stepKey";
import { ASK_KEY, takesAskKey } from "../asks/askKey";
import { CALL_KEY, takesCallKey } from "../flare/callKey";
import {
  GROUPS,
  SHORTCUTS,
  covers,
  keycaps,
  shortcut,
  type Scope,
} from "./catalog";
import { SHELL_CHORDS, ariaKeyShortcuts, matchesChord } from "./chords";

/** Every key a keyboard can name: printable ASCII and the named keys a handler might take. */
const PRINTABLE = Array.from({ length: 0x7f - 0x20 }, (_, i) =>
  String.fromCharCode(0x20 + i),
);
const NAMED = [
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Tab",
  "Backspace",
  "Delete",
  "Enter",
  "Escape",
  "Home",
  "End",
  "PageUp",
  "PageDown",
  "Insert",
  "Shift",
  "Control",
  "Alt",
  "Meta",
  "CapsLock",
  "F1",
  "F5",
  "F12",
  "Dead",
  "é",
];
const ALL_KEYS = [...PRINTABLE, ...NAMED];

const grid: Grid = { cols: 5, rows: 4, blocks: new Set([2, 6, 13]) };
const boardEnv: InputEnv = {
  grid,
  filled: new Set([8]),
  selection: { cell: 8, direction: "across" },
  frozen: false,
};

function chordList(scope: Scope): string[] {
  return SHORTCUTS.filter((s) => s.scopes.includes(scope)).flatMap((s) =>
    s.chords.map((c) => c.key),
  );
}

describe("the catalog's shape", () => {
  it("lists every shortcut under a known group, with a label and at least one chord", () => {
    const groups = new Set(GROUPS.map((g) => g.id));
    for (const s of SHORTCUTS) {
      expect(groups.has(s.group), s.id).toBe(true);
      expect(s.label.length, s.id).toBeGreaterThan(0);
      expect(s.chords.length, s.id).toBeGreaterThan(0);
      expect(s.scopes.length, s.id).toBeGreaterThan(0);
    }
    expect(new Set(SHORTCUTS.map((s) => s.id)).size).toBe(SHORTCUTS.length);
  });

  it("gives every group at least one shortcut", () => {
    for (const g of GROUPS)
      expect(
        SHORTCUTS.some((s) => s.group === g.id),
        g.id,
      ).toBe(true);
  });

  it("names the shell chords by reference, so the menu hint and the pane read one value", () => {
    expect(shortcut("commandMenu").chords).toEqual([SHELL_CHORDS.commandMenu]);
    expect(shortcut("sidebar").chords).toEqual([SHELL_CHORDS.sidebar]);
    expect(shortcut("shortcuts").chords).toEqual([SHELL_CHORDS.shortcuts]);
    expect(shortcut("settings").chords).toEqual([SHELL_CHORDS.settings]);
  });
});

describe("keycaps render per platform", () => {
  it("draws ⌘ on a Mac and Ctrl elsewhere for the modifier", () => {
    expect(keycaps(SHELL_CHORDS.shortcuts, true)).toEqual(["⌘", "/"]);
    expect(keycaps(SHELL_CHORDS.shortcuts, false)).toEqual(["Ctrl", "/"]);
    expect(keycaps(SHELL_CHORDS.commandMenu, true)).toEqual(["⌘", "K"]);
    expect(keycaps(SHELL_CHORDS.settings, true)).toEqual(["⌘", "⇧", ","]);
    expect(keycaps(SHELL_CHORDS.settings, false)).toEqual([
      "Ctrl",
      "Shift",
      ",",
    ]);
  });

  it("draws Shift as ⇧ on a Mac and as a word elsewhere, ahead of the key", () => {
    expect(keycaps({ key: "Tab", shift: true }, true)).toEqual(["⇧", "Tab"]);
    expect(keycaps({ key: "Tab", shift: true }, false)).toEqual([
      "Shift",
      "Tab",
    ]);
  });

  it("draws arrows as glyphs, the space bar as a word, a key class as its range", () => {
    expect(keycaps({ key: "ArrowLeft" }, false)).toEqual(["←"]);
    expect(keycaps({ key: " " }, true)).toEqual(["Space"]);
    expect(keycaps({ key: "A-Z" }, true)).toEqual(["A–Z"]);
    expect(keycaps({ key: "Backspace" }, true)).toEqual(["⌫"]);
    expect(keycaps({ key: "Backspace" }, false)).toEqual(["Backspace"]);
  });
});

describe("aria-keyshortcuts reads the same chord", () => {
  it("names the platform's modifier the way ARIA spells it", () => {
    expect(ariaKeyShortcuts(SHELL_CHORDS.commandMenu, true)).toBe("Meta+K");
    expect(ariaKeyShortcuts(SHELL_CHORDS.commandMenu, false)).toBe("Control+K");
    expect(ariaKeyShortcuts({ key: "Tab", shift: true }, false)).toBe(
      "Shift+Tab",
    );
  });
});

describe("every key a handler takes is listed (probe over every key)", () => {
  it("the board: each key keyEffect handles, shifted or not, is in the board scope", () => {
    for (const key of ALL_KEYS)
      for (const shift of [false, true])
        if (keyEffect(boardEnv, key, shift) !== null)
          expect(covers("board", key, { shift }), `board ${key}`).toBe(true);
  });

  it("the board, frozen after a terminal state: the same keys and no others", () => {
    for (const key of ALL_KEYS)
      if (keyEffect({ ...boardEnv, frozen: true }, key, false) !== null)
        expect(covers("board", key), `frozen ${key}`).toBe(true);
  });

  it("F6: the call key is listed on the board, and it is the only key the call takes", () => {
    for (const key of ALL_KEYS)
      if (takesCallKey(key))
        expect(covers("board", key), `call ${key}`).toBe(true);
  });

  it("the rebus entry (design/solve/REBUS.md R3, R11 to R13): each key that opens one, and each key an open one takes, is in the board scope", () => {
    const values = new Map([[8, "A"]]);
    for (const entry of [null, openRebus(8, "A"), openRebus(8, null)])
      for (const key of ALL_KEYS)
        for (const shift of [false, true])
          if (rebusKeyEffect(boardEnv, values, entry, key, shift) !== null)
            expect(
              covers("board", key, { shift }),
              `rebus ${key} (${entry === null ? "closed" : "open"})`,
            ).toBe(true);
  });

  it("reactions: each key the idle reaction map consumes is listed in both rooms", () => {
    for (const key of ALL_KEYS) {
      const r = reactionKeyDown(
        DEFAULT_RESOLVED_REACTION_SET,
        REACTION_KEYS_IDLE,
        key,
        0,
        false,
      );
      if (r.consumed) {
        expect(covers("board", key), `reaction ${key}`).toBe(true);
        expect(covers("endgame", key), `reaction ${key}`).toBe(true);
      }
    }
  });

  it("the endgame: each key the play takes, in or out of Story, is in the endgame scope", () => {
    for (const key of ALL_KEYS)
      for (const story of [false, true])
        if (endgameKeyAction(key, { story, onButton: false }) !== null)
          expect(covers("endgame", key), `endgame ${key}`).toBe(true);
  });

  it("the shell: the only modifier chords anything takes are the listed ones", () => {
    for (const mac of [true, false])
      for (const shift of [false, true])
        for (const code of [undefined, "Comma"])
          for (const key of ALL_KEYS) {
            const e = {
              key,
              ...(code === undefined ? {} : { code }),
              metaKey: mac,
              ctrlKey: !mac,
              altKey: false,
              shiftKey: shift,
            };
            const taken =
              isCommandMenuKey(e, mac) ||
              Object.values(SHELL_CHORDS).some((c) => matchesChord(e, c, mac));
            if (taken)
              expect(
                covers("anywhere", key, { mod: true, shift, code }),
                `mod ${shift ? "shift " : ""}${key} (${code})`,
              ).toBe(true);
          }
  });
});

describe("every listed key is taken by its handler", () => {
  it("the board: every board chord changes something", () => {
    for (const key of chordList("board")) {
      const probe = key === "A-Z" ? "q" : key === "0-9" ? "4" : key;
      if (probe === "/" || probe === "?" || probe === "!") continue; // reactions
      if (probe === CALL_KEY) continue; // the call, below
      if (probe === HIDE_KEY) continue; // the clues, below
      if (probe === STEP_KEY) continue; // everyone round the board, below
      if (probe === ASK_KEY) continue; // asking about the clue, below
      const taken =
        keyEffect(boardEnv, probe, false) !== null ||
        rebusKeyEffect(boardEnv, new Map(), null, probe, false) !== null ||
        rebusKeyEffect(
          boardEnv,
          new Map(),
          openRebus(8, null),
          probe,
          false,
        ) !== null;
      expect(taken, `board ${key}`).toBe(true);
    }
  });

  it("F6: the call is Enter, held, on the board only, outside the letters, digits and reaction keys", () => {
    const call = shortcut("callRoom");
    expect(call.chords).toEqual([{ key: CALL_KEY, held: true }]);
    expect(call.scopes).toEqual(["board"]);
    expect(call.group).toBe("reactions");
    for (const c of call.chords) expect(takesCallKey(c.key)).toBe(true);
    for (const key of ["/", "?", "!", "a", "Z", "4"])
      expect(takesCallKey(key), key).toBe(false);
  });

  it("the clues: \\ hides them, with no modifier and never from a field, and nothing on the board wants the key", () => {
    expect(shortcut("hideClues").chords).toEqual([{ key: HIDE_KEY }]);
    const press = (init: Partial<KeyboardEvent> = {}) =>
      isHideKey({ key: HIDE_KEY, target: null, ...init } as KeyboardEvent);
    expect(press()).toBe(true);
    expect(press({ metaKey: true })).toBe(false);
    expect(press({ ctrlKey: true })).toBe(false);
    expect(press({ repeat: true })).toBe(false);
    expect(keyEffect(boardEnv, HIDE_KEY, false)).toBeNull();
  });

  it("everyone round the board: - steps back, and nothing on the board or in a solved room wants the key", () => {
    // What it does is held by around/useStepBack.test.tsx.
    expect(shortcut("stepBack").chords).toEqual([{ key: STEP_KEY }]);
    expect(keyEffect(boardEnv, STEP_KEY, false)).toBeNull();
    for (const story of [true, false])
      expect(endgameKeyAction(STEP_KEY, { story, onButton: false })).toBeNull();
  });

  it("ASKING A5: @ opens the clue's menu, however the keyboard makes it, and nothing else in a room wants the key", () => {
    const ask = shortcut("askAbout");
    expect(ask.chords).toEqual([{ key: ASK_KEY }]);
    expect(ask.scopes).toEqual(["board"]);
    expect(takesAskKey({ key: "@", metaKey: false })).toBe(true);
    expect(takesAskKey({ key: "@", metaKey: true })).toBe(false);
    for (const key of ALL_KEYS)
      if (key !== ASK_KEY)
        expect(takesAskKey({ key, metaKey: false }), key).toBe(false);
    for (const shift of [true, false]) {
      expect(keyEffect(boardEnv, ASK_KEY, shift)).toBeNull();
      expect(
        rebusKeyEffect(boardEnv, new Map(), null, ASK_KEY, shift),
      ).toBeNull();
    }
    expect(takesCallKey(ASK_KEY)).toBe(false);
    for (const story of [true, false])
      expect(endgameKeyAction(ASK_KEY, { story, onButton: false })).toBeNull();
  });

  it("REBUS R12: an open entry lists Enter to write it and Escape to cancel it", () => {
    expect(shortcut("rebusDone").chords.map((c) => c.key)).toEqual(["Enter"]);
    expect(shortcut("rebusCancel").chords.map((c) => c.key)).toEqual([
      "Escape",
    ]);
    expect(shortcut("rebusCancel").scopes).toEqual(["board"]);
  });

  it("reactions: every reaction chord is consumed by the idle reaction map", () => {
    for (const key of shortcut("react").chords.map((c) => c.key))
      expect(
        reactionKeyDown(
          DEFAULT_RESOLVED_REACTION_SET,
          REACTION_KEYS_IDLE,
          key,
          0,
          false,
        ).consumed,
        key,
      ).toBe(true);
  });

  it("the endgame: every endgame chord maps to an action", () => {
    for (const s of SHORTCUTS.filter((s) => s.group === "endgame"))
      for (const c of s.chords)
        expect(
          endgameKeyAction(c.key, { story: false, onButton: false }),
          `${s.id} ${c.key}`,
        ).not.toBeNull();
  });

  it("the shell: each chord matches only itself, on either platform", () => {
    for (const mac of [true, false]) {
      const press = (key: string, shiftKey = false) => ({
        key,
        metaKey: mac,
        ctrlKey: !mac,
        altKey: false,
        shiftKey,
      });
      expect(isCommandMenuKey(press("k"), mac)).toBe(true);
      expect(matchesChord(press("b"), SHELL_CHORDS.sidebar, mac)).toBe(true);
      expect(matchesChord(press("/"), SHELL_CHORDS.shortcuts, mac)).toBe(true);
      // ⌘? is Shift held over /: not the shortcuts chord.
      expect(matchesChord(press("?", true), SHELL_CHORDS.shortcuts, mac)).toBe(
        false,
      );
      // The other platform's modifier does nothing.
      expect(
        matchesChord(
          { ...press("/"), metaKey: !mac, ctrlKey: mac },
          SHELL_CHORDS.shortcuts,
          mac,
        ),
      ).toBe(false);
    }
  });

  it("Settings: the comma key with Shift and the modifier, whatever character the browser calls it", () => {
    for (const mac of [true, false]) {
      const press = {
        code: "Comma",
        metaKey: mac,
        ctrlKey: !mac,
        altKey: false,
        shiftKey: true,
      };
      const opens = (over: object) =>
        matchesChord(
          { ...press, key: "<", ...over },
          SHELL_CHORDS.settings,
          mac,
        );
      // A US keyboard, one that keeps the comma while Command is held, and a German one.
      for (const key of [",", "<", ";"]) {
        expect(opens({ key }), key).toBe(true);
        expect(opens({ key, metaKey: false, ctrlKey: false }), key).toBe(false);
        expect(opens({ key, shiftKey: false }), key).toBe(false);
        expect(opens({ key, altKey: true }), key).toBe(false);
        expect(opens({ key, metaKey: !mac, ctrlKey: mac }), key).toBe(false);
        // No other shell chord wants the press.
        for (const [id, chord] of Object.entries(SHELL_CHORDS))
          if (id !== "settings")
            expect(matchesChord({ ...press, key }, chord, mac), id).toBe(false);
      }
      // A comma that sits on another key is a comma all the same.
      expect(opens({ key: ",", code: "KeyM" })).toBe(true);
      // Where that key types a letter (Dvorak's W, Bépo's G), the press is the letter's.
      expect(opens({ key: "W" })).toBe(false);
      expect(opens({ key: "g" })).toBe(false);
      // The next key along is not it.
      expect(opens({ key: ">", code: "Period" })).toBe(false);
    }
  });

  it("Settings leaves a solved room its < and ,: those are taken bare, this one only with the modifier", () => {
    for (const key of [",", "<"]) {
      expect(covers("endgame", key)).toBe(true);
      expect(covers("endgame", key, { mod: true, shift: true })).toBe(false);
      expect(covers("anywhere", key, { shift: true, code: "Comma" })).toBe(
        false,
      );
      expect(
        covers("anywhere", key, { mod: true, shift: true, code: "Comma" }),
      ).toBe(true);
    }
  });
});
