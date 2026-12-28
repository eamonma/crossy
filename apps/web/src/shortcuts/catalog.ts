// The one list of every keyboard shortcut on web: its group, its keys as data, what it does and
// where it works. Settings' Keyboard section and the ⌘/ dialog render it; the shell's modifier
// chords come from chords.ts, which their handlers match against too. catalog.test.ts probes
// every key handler with every key a keyboard sends and fails on a key the list does not name,
// and on a listed key no handler takes. Pure: labels come from the copy table, the platform
// arrives as an argument.
import { Copy } from "@crossy/copy/web";
import {
  DIGITS,
  LETTERS,
  SHELL_CHORDS,
  isChordKey,
  type Chord,
} from "./chords";
import { CALL_KEY } from "../flare/callKey";
import { STEP_KEY } from "../around/stepKey";
import { ASK_KEY } from "../asks/askKey";

/** Where a shortcut works. */
export type Scope = "anywhere" | "board" | "endgame";

export type GroupId = "anywhere" | "board" | "reactions" | "endgame";

export interface ShortcutGroup {
  readonly id: GroupId;
  readonly heading: string;
}

export interface Shortcut {
  readonly id: string;
  readonly group: GroupId;
  readonly scopes: readonly Scope[];
  /** Alternatives: any one of them does it. */
  readonly chords: readonly Chord[];
  /** What it does, verb first. */
  readonly label: string;
  /** A Settings section that says more, linked from the row. */
  readonly link?: { readonly section: string; readonly label: string };
}

const K = Copy.keyboard;

export const GROUPS: readonly ShortcutGroup[] = [
  { id: "anywhere", heading: K.group.anywhere },
  { id: "board", heading: K.group.board },
  { id: "reactions", heading: K.group.reactions },
  { id: "endgame", heading: K.group.endgame },
];

const keys = (...names: string[]): Chord[] => names.map((key) => ({ key }));

export const SHORTCUTS: readonly Shortcut[] = [
  {
    id: "commandMenu",
    group: "anywhere",
    scopes: ["anywhere"],
    chords: [SHELL_CHORDS.commandMenu],
    label: K.shortcut.commandMenu,
  },
  {
    id: "sidebar",
    group: "anywhere",
    scopes: ["anywhere"],
    chords: [SHELL_CHORDS.sidebar],
    label: K.shortcut.sidebar,
  },
  {
    id: "shortcuts",
    group: "anywhere",
    scopes: ["anywhere"],
    chords: [SHELL_CHORDS.shortcuts],
    label: K.shortcut.shortcuts,
  },
  {
    id: "settings",
    group: "anywhere",
    scopes: ["anywhere"],
    chords: [SHELL_CHORDS.settings],
    label: K.shortcut.settings,
  },

  {
    id: "type",
    group: "board",
    scopes: ["board"],
    chords: keys(LETTERS, DIGITS),
    label: K.shortcut.type,
  },
  {
    id: "arrows",
    group: "board",
    scopes: ["board"],
    chords: keys("ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"),
    label: K.shortcut.arrows,
  },
  {
    id: "nextClue",
    group: "board",
    scopes: ["board"],
    chords: keys("Tab"),
    label: K.shortcut.nextClue,
  },
  {
    id: "previousClue",
    group: "board",
    scopes: ["board"],
    chords: [{ key: "Tab", shift: true }],
    label: K.shortcut.previousClue,
  },
  {
    id: "backspace",
    group: "board",
    scopes: ["board"],
    chords: keys("Backspace", "Delete"),
    label: K.shortcut.backspace,
  },
  {
    id: "space",
    group: "board",
    scopes: ["board"],
    chords: keys(" "),
    label: K.shortcut.space,
  },
  {
    id: "pencil",
    group: "board",
    scopes: ["board"],
    chords: keys("."),
    label: K.shortcut.pencil,
  },
  {
    id: "pencilOnce",
    group: "board",
    scopes: ["board"],
    chords: [{ key: LETTERS, shift: true }],
    label: K.shortcut.pencilOnce,
  },

  {
    id: "rebus",
    group: "board",
    scopes: ["board"],
    chords: keys("Escape", "Insert"),
    label: K.shortcut.rebus,
  },
  {
    id: "rebusDone",
    group: "board",
    scopes: ["board"],
    chords: keys("Enter"),
    label: K.shortcut.rebusDone,
  },
  {
    id: "rebusCancel",
    group: "board",
    scopes: ["board"],
    chords: keys("Escape"),
    label: K.shortcut.rebusCancel,
  },

  {
    // solveLayout/SolveFrame.tsx: on a desk or a tablet, whatever in the room has focus.
    id: "hideClues",
    group: "board",
    scopes: ["board"],
    chords: keys("\\"),
    label: K.shortcut.hideClues,
  },
  {
    // around/useStepBack.tsx: whatever in the room has focus, while somebody else is in it.
    id: "stepBack",
    group: "board",
    scopes: ["board", "endgame"],
    chords: keys(STEP_KEY),
    label: K.shortcut.stepBack,
  },

  {
    id: "react",
    group: "reactions",
    scopes: ["board", "endgame"],
    chords: keys("/", "?", "!"),
    label: K.shortcut.react,
    link: { section: "reactions", label: K.shortcut.reactLink },
  },
  {
    // Calling the room (design/solve/FLARE.md F6): Enter held half a second, on the board only.
    id: "callRoom",
    group: "reactions",
    scopes: ["board"],
    chords: [{ key: CALL_KEY, held: true }],
    label: Copy.room.flare.button,
  },
  {
    // The menu of the current clue (design/solve/ASKING.md A5), which a hold opens on any clue.
    id: "askAbout",
    group: "reactions",
    scopes: ["board"],
    chords: keys(ASK_KEY),
    label: Copy.asking.menu.shortcut,
  },

  {
    id: "play",
    group: "endgame",
    scopes: ["endgame"],
    chords: keys(" "),
    label: K.shortcut.play,
  },
  {
    id: "moment",
    group: "endgame",
    scopes: ["endgame"],
    chords: keys("ArrowRight", "ArrowLeft"),
    label: K.shortcut.moment,
  },
  {
    id: "square",
    group: "endgame",
    scopes: ["endgame"],
    chords: keys("ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Enter"),
    label: K.shortcut.square,
  },
  {
    id: "row",
    group: "endgame",
    scopes: ["endgame"],
    chords: keys("ArrowDown", "ArrowUp", "j", "k"),
    label: K.shortcut.row,
  },
  {
    id: "openWord",
    group: "endgame",
    scopes: ["endgame"],
    chords: keys("Enter"),
    label: K.shortcut.openWord,
  },
  {
    id: "close",
    group: "endgame",
    scopes: ["endgame"],
    chords: keys("Escape"),
    label: K.shortcut.close,
  },
  {
    id: "speed",
    group: "endgame",
    scopes: ["endgame"],
    // < and > are the same keys with Shift held, which the play reads the same way.
    chords: [
      { key: "," },
      { key: "." },
      { key: "<", alias: true },
      { key: ">", alias: true },
    ],
    label: K.shortcut.speed,
  },
  {
    id: "boost",
    group: "endgame",
    scopes: ["endgame"],
    chords: [{ key: "Shift", held: true }],
    label: K.shortcut.boost,
  },
];

/** The shortcut with this id; throws on a typo so a caller cannot render nothing quietly. */
export function shortcut(id: string): Shortcut {
  const found = SHORTCUTS.find((s) => s.id === id);
  if (found === undefined) throw new Error(`no shortcut ${id}`);
  return found;
}

/** The chords a row draws: an alias of a key already drawn (< for ,) stays off the row. */
export function shownChords(s: Shortcut): readonly Chord[] {
  return s.chords.filter((c) => c.alias !== true);
}

function keyMatches(chord: Chord, key: string, code?: string): boolean {
  if (chord.key === LETTERS) return /^[A-Za-z]$/.test(key);
  if (chord.key === DIGITS) return /^[0-9]$/.test(key);
  return isChordKey({ key, code }, chord);
}

/** Whether the catalog lists this key in this scope. A chord that needs Shift or the modifier
 *  covers the key only with it held; a plain chord covers the key with Shift or without. */
export function covers(
  scope: Scope,
  key: string,
  held: {
    readonly shift?: boolean;
    readonly mod?: boolean;
    /** The physical key, where the probe has one. */
    readonly code?: string | undefined;
  } = {},
): boolean {
  return SHORTCUTS.some(
    (s) =>
      s.scopes.includes(scope) &&
      s.chords.some(
        (c) =>
          keyMatches(c, key, held.code) &&
          (c.shift !== true || held.shift === true) &&
          (c.mod === true) === (held.mod === true),
      ),
  );
}

const MAC_GLYPHS: Record<string, string> = {
  Backspace: "⌫",
  Delete: "⌦",
  Enter: "↩",
};

/** The labels a chord draws, one per keycap, in the platform's own order and glyphs. */
export function keycaps(chord: Chord, mac: boolean): string[] {
  const caps: string[] = [];
  if (chord.mod === true) caps.push(mac ? "⌘" : K.key.ctrl);
  if (chord.shift === true && chord.key !== "Shift")
    caps.push(mac ? "⇧" : K.key.shift);
  caps.push(keyLabel(chord.key, mac));
  return caps;
}

function keyLabel(key: string, mac: boolean): string {
  if (mac && MAC_GLYPHS[key] !== undefined) return MAC_GLYPHS[key];
  switch (key) {
    case LETTERS:
      return K.key.letters;
    case DIGITS:
      return K.key.digits;
    case " ":
      return K.key.space;
    case "Tab":
      return K.key.tab;
    case "Shift":
      return mac ? "⇧" : K.key.shift;
    case "Enter":
      return K.key.enter;
    case "Escape":
      return K.key.escape;
    case "Insert":
      return K.key.insert;
    case "Backspace":
      return K.key.backspace;
    case "Delete":
      return K.key.delete;
    case "ArrowLeft":
      return "←";
    case "ArrowRight":
      return "→";
    case "ArrowUp":
      return "↑";
    case "ArrowDown":
      return "↓";
    default:
      // ASCII-only casing (INV-1).
      return key.replace(/[a-z]/g, (c) =>
        String.fromCharCode(c.charCodeAt(0) - 32),
      );
  }
}
