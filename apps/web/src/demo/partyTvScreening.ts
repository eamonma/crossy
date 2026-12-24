// The party TV's screening on a synthetic room, for `?demo=party-tv&screening=1` (PartyTvLab.tsx):
// the worst room the fixtures make for the screening's Page. The endgame lab's 21 by 21 ("big")
// folded from eight people to six, the fixtures' longest name on whoever typed most in 6 Down, and
// 6 Down's clue the longest. The real store is fed a completed board with the room's playback, and
// the TV's real replay player and follower read it, as TvApp builds them. Fixture only; no
// networking.
import { HARD_NAMES } from "./hardNames";
import type { Board, Participant, RoomPlayback } from "@crossy/protocol";
import type { Puzzle } from "../domain/types";
import { createFollower, roomFeedOf } from "../party/follower/follower";
import { createScreenPlayer, TV_TIMING } from "../party/follower/screen";
import type { TvScreening } from "../party/tv/useScreening";
import { GameStore } from "../store/gameStore";
import { endgameFixture } from "./endgameFixtures";
import { withProse } from "./endgameProse";

export const SCREENING_LONG_NAME = "Bartholomew Featherstonehaugh-Cholmondly";
const LONG_CLUE =
  "Charles and Ray, whose 1956 lounge chair and ottoman began as a birthday present for the director Billy Wilder and has stayed in production, almost unchanged, ever since";

/** The words the lab can put up, worst first. */
export const SCREENING_WORDS = {
  "6D": {
    num: 6,
    dir: "down",
    note: "8 letters, 3 people, wrong letters, the longest clue",
  },
  "46A": { num: 46, dir: "across", note: "4 letters, 3 people" },
  "48D": { num: 48, dir: "down", note: "2 letters" },
  "40D": { num: 40, dir: "down", note: "11 letters, all six, 32 rows" },
  "15D": { num: 15, dir: "down", note: "5 letters, one person" },
  "103D": { num: 103, dir: "down", note: "4 letters, all six" },
} as const;
export type ScreeningWordKey = keyof typeof SCREENING_WORDS;

/** Every member's name long, for `names=long`: the worst case for a row and the cast key. */
const LONG_NAMES = [
  "Bartholomew Featherstonehaugh-Cholmondly",
  "Maximiliana Oyelaran-Whitcombe",
  "Konstantinos Papadimitriou",
  "Wilhelmina Vanderhoeven",
  "Christabelle Okonkwo-Lindqvist",
  "Alessandro Montgomery-Ishikawa",
];

/** The word the lab makes one person's: every keystroke in it goes to its first typist. */
const SOLO_WORD = 15;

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

export interface ScreeningLab {
  readonly store: GameStore;
  readonly puzzle: Puzzle;
  readonly name: string;
  readonly screening: TvScreening;
  /** Put a word up (again), or take it down with null; the replay pauses or plays at `row`. */
  show(word: ScreeningWordKey | null): void;
  /** Play the room's replay from a row, with no word up. */
  play(fromRow: number): void;
  dispose(): void;
}

export function screeningLab(opts: {
  reduced: boolean;
  /** Where the room's replay stands, as a share of its rows. */
  at: number;
  /** `long`: every member's name long. `hard`: hardNames.ts. */
  names?: "usual" | "long" | "hard";
}): ScreeningLab {
  const f = endgameFixture("big");
  const folded = fold(f.keystrokes);
  const solo = f.puzzle.downClues.find((c) => c.number === SOLO_WORD);
  const soloBy = folded.events.find((e) =>
    solo?.cells.includes(e.cell),
  )?.userId;
  const keystrokes = {
    ...folded,
    events: folded.events.map((e) =>
      soloBy !== undefined && solo?.cells.includes(e.cell)
        ? { ...e, userId: soloBy }
        : e,
    ),
  };
  const picks = fold(f.picks);
  const prose = withProse(f.puzzle);
  const main = prose.downClues.find((c) => c.number === 6);
  const typed = new Map<string, number>();
  for (const e of keystrokes.events)
    if (main?.cells.includes(e.cell))
      typed.set(e.userId, (typed.get(e.userId) ?? 0) + 1);
  const most = [...typed.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const members = f.members.slice(0, 6).map((m, i) => ({
    ...m,
    name:
      opts.names === "long" || opts.names === "hard"
        ? ((opts.names === "long" ? LONG_NAMES : HARD_NAMES)[i] ?? m.name)
        : m.userId === most
          ? SCREENING_LONG_NAME
          : m.name,
  }));
  const puzzle: Puzzle = {
    ...prose,
    downClues: prose.downClues.map((c) =>
      c.number === 6 ? { ...c, text: LONG_CLUE } : c,
    ),
  };

  const player = createScreenPlayer({
    play: { keystrokes, picks, titles: [] },
    puzzle,
    members: members.map(({ userId, name, color }) => ({
      userId,
      name,
      color,
    })),
    reduceMotion: opts.reduced,
  });
  player.start();
  const fp = player.log.fp;
  const rows = player.log.rows.length;
  const row = Math.max(0, Math.min(rows - 1, Math.floor(rows * opts.at)));
  const by = members[3]?.userId ?? "";

  // A screen seat has no roster row (PROTOCOL.md §12b): the room is its members alone.
  const participants: Participant[] = members.map((m) => ({
    userId: m.userId,
    displayName: m.name,
    avatarUrl: null,
    color: m.color,
    role: "solver",
    connected: true,
  }));
  const cells = puzzle.cols * puzzle.rows;
  const writer = new Map<number, string>();
  for (const e of keystrokes.events)
    if (e.value !== null) writer.set(e.cell, e.userId);
  const board = (playback: RoomPlayback | null): Board => ({
    seq: 900,
    status: "completed",
    firstFillAt: "2026-12-19T20:00:00Z",
    completedAt: "2026-12-19T21:10:00Z",
    abandonedAt: null,
    cells: Array.from({ length: cells }, (_, i) => {
      const v = f.letters.get(i);
      return v === undefined
        ? { v: null, by: null }
        : { v, by: writer.get(i) ?? by };
    }),
    checkedWrongCells: [],
    checkCount: 0,
    checkVote: null,
    participants,
    cursors: [],
    recentCommandIds: [],
    stats: {
      solveTimeSeconds: keystrokes.durationSeconds,
      totalEvents: keystrokes.events.length,
      participantCount: members.length,
      checkCount: 0,
    },
    playback,
    screens: 1,
  });

  const store = new GameStore({ transport: { send() {} } });
  store.receive({ type: "sync", board: board(null) });
  const follower = createFollower({
    role: "tv",
    userId: null,
    log: player.log,
    player: player.handle,
    feed: roomFeedOf(store),
    reduceMotion: opts.reduced,
    timing: TV_TIMING,
  });

  let rev = 0;
  const send = (
    state: "playing" | "paused",
    at: number,
    word?: { num: number; dir: "across" | "down" },
  ): void => {
    rev += 1;
    store.receive({
      type: "playback",
      rev,
      touchRev: rev,
      fp,
      row: at,
      state,
      by,
      via: "press",
      nonce: `lab-${rev}`,
      ...(word === undefined ? {} : { word }),
    });
  };

  return {
    store,
    puzzle,
    name: f.name,
    screening: { player, follower, titles: [] },
    show(key) {
      if (key === null) return send("paused", row);
      const w = SCREENING_WORDS[key];
      send("paused", row, { num: w.num, dir: w.dir });
    },
    play(fromRow) {
      send("playing", Math.max(0, Math.min(rows - 1, fromRow)));
    },
    dispose() {
      follower.dispose();
      player.stop();
    },
  };
}
