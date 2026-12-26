// The picture over "Make room for cross-references" (design/settings/UX.md, "Board"): the web's copy
// of the facts in vectors/settings/makeRoom.json, what is shown at each moment, and its paint. A
// diagram, not a small board, so it says one thing: off, friends are seen first; on, the word the
// clue names. MakeRoomDiagram draws it. Pure; the time is passed in.
import { IDENTITY_ROSTER } from "../identityRoster";

export const MAKE_ROOM = {
  grid: { columns: 5, rows: 4 },
  you: 0,
  before: 18,
  clue: "See 5-Down",
  named: { number: 5, squares: [4, 9, 14, 19] },
  friends: [
    { color: "violet", square: 7 },
    { color: "orange", square: 13 },
    { color: "teal", square: 16 },
  ],
  friendsLeft: 0.3,
  legs: { on: 200, off: 250 },
  replay: [
    { at: 0, you: "before", clue: false, named: "plain" },
    { at: 600, you: "you", clue: true, named: "light" },
    { at: 900, only: "on", leg: "on", named: "full", friends: "faint" },
  ],
  rest: {
    on: { you: "you", clue: true, named: "full", friends: "faint" },
    off: { you: "you", clue: true, named: "light", friends: "strong" },
  },
} as const satisfies Facts;

interface Shown {
  /** Your square: where you were, or the clue you land on. */
  readonly you: "before" | "you";
  readonly clue: boolean;
  /** The word the clue names. */
  readonly named: "plain" | "light" | "full";
  readonly friends: "strong" | "faint";
}

type Leg = "on" | "off";

interface Facts {
  readonly grid: { readonly columns: number; readonly rows: number };
  readonly you: number;
  readonly before: number;
  readonly clue: string;
  readonly named: {
    readonly number: number;
    readonly squares: readonly number[];
  };
  readonly friends: readonly {
    readonly color: string;
    readonly square: number;
  }[];
  readonly friendsLeft: number;
  readonly legs: Readonly<Record<Leg, number>>;
  readonly replay: readonly Step[];
  readonly rest: Readonly<Record<Leg, Shown>>;
}

interface Step extends Partial<Shown> {
  readonly at: number;
  readonly only?: Leg;
  readonly leg?: Leg;
}

/** One moment of the picture, and the leg it is eased into it by; null for a cut. */
export interface MakeRoomFrame extends Shown {
  readonly leg: Leg | null;
}

const steps = (on: boolean): readonly Step[] =>
  (MAKE_ROOM.replay as readonly Step[]).filter(
    (s) => s.only === undefined || (s.only === "on") === on,
  );

/** What is shown with the switch at `on`: `at` milliseconds into a Replay, or null at rest. A
 * resting picture eases by its own value's leg, which is what a press of the switch plays. */
export function makeRoomFrame(on: boolean, at: number | null): MakeRoomFrame {
  const value = on ? "on" : "off";
  if (at === null) return { ...MAKE_ROOM.rest[value], leg: value };
  let shown: Shown = {
    you: "before",
    clue: false,
    named: "plain",
    friends: "strong",
  };
  let leg: Leg | null = null;
  for (const step of steps(on)) {
    if (step.at > at) break;
    const { at: from, only, leg: by, ...change } = step;
    void from;
    void only;
    shown = { ...shown, ...change };
    leg = by ?? null;
  }
  return { ...shown, leg };
}

/** The next instant after `at` that a Replay must be drawn at, the last being its end; null once
 * it is over. */
export function nextMoment(on: boolean, at: number): number | null {
  const moments = steps(on).flatMap((s) =>
    s.leg === undefined ? [s.at] : [s.at, s.at + MAKE_ROOM.legs[s.leg]],
  );
  return moments.find((m) => m > at) ?? null;
}

/** A friend's dot, in a square 36 units wide. */
export const DOT_RADIUS = 6.5;

/**
 * The paint each mode needs of its own. `coat` is how much of a friend's colour is on their square,
 * more than the board's, since no puck or arrow helps it here. `light` is the word at rest: by day
 * the board's own cross-reference tint, eased toward the square so friends come first; by night a
 * step past your word's slate, because the board's own is too faint to be seen at this size.
 * `number` is the ink of the word's number: quieter than a letter, and still 4.5:1 on the gold.
 */
export const PAINT = {
  light: {
    coat: 0.16,
    number: 0.72,
    light: { of: "--cell-xref", share: 0.65, over: "--cell-default" },
  },
  dark: {
    coat: 0.3,
    number: 0.92,
    light: { of: "--cell-word", share: 0.96, over: "--color-text" },
  },
} as const;

/** A roster colour by the name the facts use. */
export function friendColor(name: string, isDark: boolean): string {
  const slot = IDENTITY_ROSTER.find((s) => s.name === name);
  if (slot === undefined) throw new Error(`no roster colour "${name}"`);
  return isDark ? slot.dark : slot.light;
}
