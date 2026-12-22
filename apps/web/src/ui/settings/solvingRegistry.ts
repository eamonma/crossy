// The web's Solving registry (vectors/settings/solving.json; its README says what adding a setting
// takes). One entry per setting the web carries, binding the manifest's id to its localStorage key
// and its navigation pref. The Solving section renders from here and useNavPrefs reads and writes
// through it, so a new setting is one entry. solvingRegistry.test.ts pins it to the manifest.
//
// Stored keys and values never change once shipped: a choice a person already made survives.
import { Copy } from "@crossy/copy/web";
import type { NavPrefs } from "../../input/prefs";

export type SolvingGroupId = "withinWord" | "betweenClues" | "board";
export type SolvingDemo = "route" | "clueHop" | "makeRoom";

export interface SolvingGroup {
  readonly id: SolvingGroupId;
  /** The section title's copy key. */
  readonly title: string;
  readonly demo: SolvingDemo | null;
}

interface Common {
  readonly id: string;
  readonly group: SolvingGroupId;
  /** The localStorage key, `crossy:nav:*`. */
  readonly storedKey: string;
  /** The demo that replays when this setting changes, or null. */
  readonly replays: SolvingDemo | null;
}

export interface SwitchSetting extends Common {
  readonly kind: "switch";
  readonly copy: {
    readonly title: string;
    readonly on: string;
    readonly off: string;
  };
  readonly read: (prefs: NavPrefs) => boolean;
  readonly write: (prefs: NavPrefs, on: boolean) => NavPrefs;
  readonly encode: (on: boolean) => string;
  readonly decode: (raw: string | null) => boolean | undefined;
}

export interface ChoiceOption {
  readonly value: string;
  readonly label: string;
  readonly explanation?: string;
}

export interface ChoiceSetting extends Common {
  readonly kind: "choice";
  readonly copy: { readonly title: string };
  readonly options: readonly ChoiceOption[];
  /** The manifest's option value for the pref. */
  readonly read: (prefs: NavPrefs) => string;
  readonly write: (prefs: NavPrefs, value: string) => NavPrefs;
  readonly encode: (value: string) => string;
  readonly decode: (raw: string | null) => string | undefined;
}

export type SolvingSetting = SwitchSetting | ChoiceSetting;

/** The page's sections on the web, in order. Touch is touch-only. */
export const SOLVING_GROUPS: readonly SolvingGroup[] = [
  {
    id: "withinWord",
    title: "settings.solving.group.withinWord",
    demo: "route",
  },
  {
    id: "betweenClues",
    title: "settings.solving.group.betweenClues",
    demo: "clueHop",
  },
  {
    id: "board",
    title: "settings.solving.board.title",
    demo: "makeRoom",
  },
];

/** A switch stored as "1" or "0" (anything else keeps the default). */
function flag(
  entry: Omit<SwitchSetting, "kind" | "encode" | "decode" | "copy"> & {
    readonly copyKey: string;
  },
): SwitchSetting {
  const { copyKey, ...rest } = entry;
  return {
    ...rest,
    kind: "switch",
    copy: {
      title: `${copyKey}.title`,
      on: `${copyKey}.on`,
      off: `${copyKey}.off`,
    },
    encode: (on) => (on ? "1" : "0"),
    decode: (raw) => (raw === "1" ? true : raw === "0" ? false : undefined),
  };
}

/** Every setting the web carries, in page order (group by group). */
export const SOLVING_SETTINGS: readonly SolvingSetting[] = [
  flag({
    id: "skipFilledInWord",
    group: "withinWord",
    copyKey: "settings.solving.skipFilled",
    storedKey: "crossy:nav:skip-filled",
    replays: "route",
    read: (p) => p.skipFilledInWord,
    write: (p, on) => ({ ...p, skipFilledInWord: on }),
  }),
  {
    id: "endOfWord",
    kind: "choice",
    group: "withinWord",
    copy: { title: "settings.solving.endOfWord.title" },
    options: [
      {
        value: "firstBlank",
        label: "settings.solving.endOfWord.firstBlank",
        explanation: "settings.solving.endOfWord.firstBlankExplanation",
      },
      {
        value: "nextClue",
        label: "settings.solving.endOfWord.nextClue",
        explanation: "settings.solving.endOfWord.nextClueExplanation",
      },
    ],
    storedKey: "crossy:nav:end-of-word",
    replays: "route",
    read: (p) => (p.endOfWord === "next-clue" ? "nextClue" : "firstBlank"),
    write: (p, value) => ({
      ...p,
      endOfWord: value === "nextClue" ? "next-clue" : "first-blank",
    }),
    encode: (value) => (value === "nextClue" ? "next-clue" : "first-blank"),
    decode: (raw) =>
      raw === "next-clue"
        ? "nextClue"
        : raw === "first-blank"
          ? "firstBlank"
          : undefined,
  },
  {
    id: "spaceSwitchesDirection",
    kind: "switch",
    group: "withinWord",
    copy: {
      title: "settings.solving.space.title",
      on: "settings.solving.space.on",
      off: "settings.solving.space.off",
    },
    storedKey: "crossy:nav:space",
    replays: null,
    read: (p) => p.space === "switch-direction",
    write: (p, on) => ({
      ...p,
      space: on ? "switch-direction" : "clear-and-advance",
    }),
    encode: (on) => (on ? "switch-direction" : "clear-and-advance"),
    decode: (raw) =>
      raw === "switch-direction"
        ? true
        : raw === "clear-and-advance"
          ? false
          : undefined,
  },
  flag({
    id: "skipFinishedClues",
    group: "betweenClues",
    copyKey: "settings.solving.skipFinished",
    storedKey: "crossy:nav:skip-finished-clues",
    replays: "clueHop",
    read: (p) => p.skipFinishedClues,
    write: (p, on) => ({ ...p, skipFinishedClues: on }),
  }),
  flag({
    id: "backspaceIntoPreviousWord",
    group: "betweenClues",
    copyKey: "settings.solving.backspace",
    storedKey: "crossy:nav:backspace-into-previous-word",
    replays: "clueHop",
    read: (p) => p.backspaceIntoPreviousWord,
    write: (p, on) => ({ ...p, backspaceIntoPreviousWord: on }),
  }),
  flag({
    id: "makeRoom",
    group: "board",
    copyKey: "settings.solving.board.makeRoom",
    storedKey: "crossy:nav:make-room",
    // The switch moves its picture itself; Replay plays what it cannot show, landing on the clue.
    replays: null,
    read: (p) => p.makeRoom,
    write: (p, on) => ({ ...p, makeRoom: on }),
  }),
];

/** The settings in one group, in order. */
export function settingsIn(group: SolvingGroupId): readonly SolvingSetting[] {
  return SOLVING_SETTINGS.filter((s) => s.group === group);
}

/** The registry entry for an id; throws on an id the web does not carry. */
export function solvingSetting(id: string): SolvingSetting {
  const entry = SOLVING_SETTINGS.find((s) => s.id === id);
  if (entry === undefined) throw new Error(`no Solving setting "${id}"`);
  return entry;
}

/** The catalog text for a dotted copy key (`settings.solving.skipFilled.title`), "" if absent. */
export function copyText(key: string): string {
  let node: unknown = Copy;
  for (const part of key.split(".")) {
    if (node === null || typeof node !== "object") return "";
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === "string" ? node : "";
}
