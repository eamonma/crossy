// PROTOTYPE (tv-story): throwaway, imported by nothing in production. Deleted when the owner picks.
//
// The worst room for the TV's word view: the endgame lab's synthetic 21 by 21 ("big"), folded from
// eight people to six, the fixtures' longest name on one of the people in the main word, clue prose
// over the grid and the longest clue on that word. Fixture only.
import type { Puzzle } from "../../domain/types";
import { endgameFixture } from "../../demo/endgameFixtures";
import { withProse } from "../../demo/endgameProse";
import type { KeystrokesResponse, WirePick } from "../../endgame/wire";

export const LONG_NAME = "Bartholomew Featherstonehaugh-Cholmondly";
const LONG_CLUE =
  "Charles and Ray, whose 1956 lounge chair and ottoman began as a birthday present for the director Billy Wilder and has stayed in production, almost unchanged, ever since";

/** The words the harness can put up, worst first. */
export const WORDS = [
  {
    key: "6D",
    num: 6,
    dir: "down" as const,
    note: "8 letters, 3 people, 9 rows, longest clue",
  },
  {
    key: "46A",
    num: 46,
    dir: "across" as const,
    note: "4 letters, 3 people, 10 rows",
  },
  {
    key: "48D",
    num: 48,
    dir: "down" as const,
    note: "2 letters, 3 people, 7 rows",
  },
  {
    key: "40D",
    num: 40,
    dir: "down" as const,
    note: "11 letters, all 6 people, 32 rows",
  },
];

export interface ProtoMember {
  readonly userId: string;
  readonly name: string;
  readonly color: string;
}

export interface ProtoRoom {
  readonly name: string;
  readonly puzzle: Puzzle;
  readonly members: readonly ProtoMember[];
  readonly keystrokes: KeystrokesResponse;
  readonly picks: readonly WirePick[];
}

/** Eight people to six: the two late joiners' keystrokes go to two of the six. */
const FOLD: Readonly<Record<string, string>> = {
  "fixture-user-7": "fixture-user-1",
  "fixture-user-8": "fixture-user-3",
};

function fold<T>(value: T): T {
  return JSON.parse(JSON.stringify(value), (_k, v: unknown) =>
    typeof v === "string" && v in FOLD ? FOLD[v] : v,
  ) as T;
}

let cache: ProtoRoom | null = null;

export function protoRoom(): ProtoRoom {
  if (cache !== null) return cache;
  const f = endgameFixture("big");
  const keystrokes = fold(f.keystrokes);
  const picks = fold(f.picks);
  const prose = withProse(f.puzzle);
  const main = prose.downClues.find((c) => c.number === 6);
  // The long name goes to whoever typed most in the main word.
  const inMain = new Map<string, number>();
  for (const e of keystrokes.events)
    if (main?.cells.includes(e.cell))
      inMain.set(e.userId, (inMain.get(e.userId) ?? 0) + 1);
  const most = [...inMain.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const members = f.members.slice(0, 6).map((m) => ({
    userId: m.userId,
    name: m.userId === most ? LONG_NAME : m.name,
    color: m.color,
  }));
  const puzzle: Puzzle = {
    ...prose,
    downClues: prose.downClues.map((c) =>
      c.number === 6
        ? { ...c, text: LONG_CLUE }
        : c.number === 40
          ? { ...c, text: "What the whole room typed at once, and then again" }
          : c,
    ),
  };
  cache = { name: f.name, puzzle, members, keystrokes, picks };
  return cache;
}
