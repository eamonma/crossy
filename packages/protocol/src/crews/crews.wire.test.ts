// The crews wire (PROTOCOL.md section 12d). First what may not be in it: INV-6 here means no letter, no
// clue and no room's invite code, for people who are not in the room and may still want to solve the
// puzzle. The branded letters are checked with every other payload's, in
// ../inv6-no-solution-leak.test.ts. Then the readers.
import { describe, expect, it } from "vitest";
import { SLOT_COUNT } from "../room-colors";
import {
  isCrewToken,
  readAddPeople,
  readCrewAndPuzzle,
  readCrewAnswer,
  readCrewGames,
  readCrewLink,
  readCrewLinkView,
  readCrewList,
  readCrewMe,
  readCrewPage,
  readCrewTiles,
  readInvitations,
  readJoinCrew,
  readJoinedInvitation,
  readMakeCrew,
  readMarkInvitation,
  readNameCrew,
} from "./read";
import type { CrewNotificationPayload } from "./notification";
import { CREW_ERRORS } from "./wire";
import type {
  CrewAndPuzzle,
  CrewAnswer,
  CrewErrorBody,
  CrewGames,
  CrewLink,
  CrewLinkView,
  CrewList,
  CrewPage,
  CrewTiles,
  GameCrewName,
  Invitations,
  JoinedInvitation,
  RoomCrew,
} from "./wire";

// --- INV-6, checked by `pnpm typecheck` ---

/** Every answer a crews route gives, and what crews add to a room's. */
type Answers =
  | CrewList
  | CrewPage
  | CrewGames
  | CrewTiles
  | CrewAnswer
  | CrewAndPuzzle
  | RoomCrew
  | CrewLink
  | CrewLinkView
  | Invitations
  | JoinedInvitation
  | GameCrewName
  | CrewErrorBody;

/** Every field name in T, at any depth. */
type FieldsIn<T> = T extends string | number | boolean | null | undefined
  ? never
  : T extends readonly (infer U)[]
    ? FieldsIn<U>
    : { [K in keyof T]-?: K | FieldsIn<T[K]> }[keyof T];

/**
 * All a crews answer may hold. A new field fails to compile until it is written here, which is the
 * moment to ask whether someone who has not solved the puzzle may read it.
 */
type Allowed =
  // people
  | ("userId" | "name" | "firstName" | "avatarUrl" | "slot" | "people")
  | ("joinedAt" | "asked" | "you" | "inCrew")
  // crews
  | ("crews" | "crew" | "crewId" | "madeBy" | "canRemove" | "link" | "full")
  | ("on" | "lastSolvedAt" | "games" | "nextBefore")
  | ("puzzleIn" | "canRemovePuzzle")
  // a puzzle's name, its pattern, and how it went
  | ("game" | "gameId" | "title" | "rows" | "cols" | "mask")
  | ("startedBy" | "startedAt" | "here" | "inRoom" | "role")
  // about how full its board is, as one of six words
  | "filled"
  | ("completedAt" | "seconds" | "by" | "others" | "open" | "solve")
  // the same laid out: where each lies, and who placed which square, as numbers and colours
  | ("tiles" | "places" | "number" | "at" | "x" | "y" | "squares" | "order")
  | ("stone" | "stones")
  // and its rarest title: the kind, who, and one square of it, but no line and no clue
  | ("lead" | "cell")
  // invitations
  | ("waiting" | "passed" | "ended" | "notices" | "invitations")
  | ("invitationId" | "kind" | "askedAt" | "askedBy" | "fromGameId")
  | ("toast" | "keptUntil" | "how" | "closedBy")
  // a puzzle being made, and who asked Slop for one: never its title or its pattern before the game
  | ("making" | "wait" | "waitingRoomId" | "size" | "level" | "words")
  | ("slop" | "askId" | "wordsPrivate")
  // errors
  | ("error" | "message");

/** The fields that hold a letter, a clue or a room's code elsewhere on the wire, for the control. */
type Forbidden =
  | ("inviteCode" | "code" | "token" | "solution" | "data" | "document")
  | ("cells" | "board" | "value" | "values" | "v" | "events" | "owners")
  | ("clues" | "clue" | "text" | "runs" | "across" | "down" | "answer");

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

const closedList: Same<FieldsIn<Answers>, Allowed> = true;
const nothingForbidden: Same<
  Extract<FieldsIn<Answers>, Forbidden>,
  never
> = true;
/** What Apple is sent of an invitation, and every phone shows on its lock screen. */
const nothingOnTheLockScreen: Same<
  Extract<FieldsIn<CrewNotificationPayload>, Forbidden>,
  never
> = true;
// The checks bite: a field added at any depth is seen.
type Leaky = { games: readonly { game: { inviteCode: string } | null }[] };
const control: Same<Extract<FieldsIn<Leaky>, Forbidden>, "inviteCode"> = true;

describe("INV-6: a crews answer has nowhere to put a letter, a clue or a room's code", () => {
  it("INV-6: the closed list of fields compiles, and holds none of the forbidden ones", () => {
    // `pnpm typecheck` is the check. These keep the symbols alive.
    expect([
      closedList,
      nothingForbidden,
      nothingOnTheLockScreen,
      control,
    ]).not.toContain(false);
  });

  it("INV-6: a letter, a clue or a code in an answer goes no further than the reader", () => {
    // Planted at every depth of every answer that names a puzzle.
    const plant = (v: unknown): unknown =>
      Array.isArray(v)
        ? v.map(plant)
        : v !== null && typeof v === "object"
          ? {
              ...Object.fromEntries(
                Object.entries(v).map(([k, x]) => [k, plant(x)]),
              ),
              inviteCode: "QQQQ7777",
              solution: ["QQQQ7777"],
              clues: { across: [{ text: "QQQQ7777" }] },
            }
          : v;
    for (const [read, answer] of [
      [readCrewList, { crews: [CREW] }],
      [readCrewPage, PAGE],
      [readCrewGames, PAGE],
      [readCrewAndPuzzle, { crew: CREW, puzzleIn: BRIEF }],
      [readCrewTiles, TILES],
      [readCrewLinkView, LINK_VIEW],
      [readInvitations, INVITATIONS],
    ] as const) {
      const got = read(plant(answer));
      expect(got).toEqual(read(answer));
      expect(got).not.toBeNull();
      expect(JSON.stringify(got)).not.toContain("QQQQ7777");
    }
  });

  it("INV-6: a mask with anything but squares in it does not read", () => {
    for (const mask of [["A."], [".1"], ["o."], ["..", ".."], ["."], "..", [1]])
      expect(
        readInvitations({
          ...INVITATIONS,
          waiting: [{ ...PUZZLE, game: { ...GAME, mask } }],
        })?.waiting,
      ).toEqual([]);
  });
});

// --- the readers ---

const MAYA = {
  userId: "maya",
  name: "Maya",
  avatarUrl: null,
  slot: 0,
  joinedAt: "2026-12-22T19:42:00.000Z",
  asked: false,
};
const THEO = {
  ...MAYA,
  userId: "theo",
  name: null,
  slot: 3,
  joinedAt: null,
  asked: true,
};
const FACE = {
  gameId: "g2",
  title: "Second Breakfast",
  rows: 1,
  cols: 2,
  mask: [".#"],
};
const BRIEF = { crewId: "sun", name: null, people: [MAYA, THEO] };
const CREW = {
  ...BRIEF,
  madeBy: "maya",
  canRemove: "maya",
  you: { invitations: "quiet", asked: ["theo"] },
  on: [
    {
      ...FACE,
      startedBy: "maya",
      startedAt: "2026-12-22T20:00:00.000Z",
      here: ["maya"],
      inRoom: false,
      slop: null,
    },
  ],
  making: [],
  lastSolvedAt: null,
};
const PAGE = {
  crew: CREW,
  link: "https://crossy.party/crew/AAAAAAAAAAAAAAAAAAAAAA",
  games: [
    {
      ...FACE,
      completedAt: "2026-12-22T19:41:00.000Z",
      seconds: 2467,
      by: ["maya"],
      others: 1,
      open: false,
      slop: null,
      canRemovePuzzle: true,
    },
  ],
  nextBefore: null,
};
const TILE = {
  ...FACE,
  number: 2,
  at: { x: -1, y: 1 },
  stone: { x: -1, y: -13 },
  completedAt: "2026-12-22T19:41:00.000Z",
  seconds: null,
  by: ["maya"],
  others: 1,
  open: false,
  people: [
    { userId: "maya", slot: 0 },
    { userId: null, slot: null },
  ],
  squares: [1, null],
  order: [0],
  lead: { kind: "closer", by: [1], cell: 0 },
};
const TILES = {
  tiles: [TILE],
  places: [
    { x: 0, y: 1 },
    { x: -1, y: 1 },
  ],
  stones: [
    { number: 1, gameId: "g1", x: -7, y: 12, cols: 15, rows: 15 },
    { number: 2, gameId: "g2", x: -1, y: -13, cols: 2, rows: 1 },
  ],
  nextBefore: 2,
};
const LINK_VIEW = {
  name: "Sunday crew",
  people: [
    { name: "Maya Lindqvist", slot: 0 },
    { name: null, slot: 3 },
  ],
  full: false,
};
const GAME = { ...FACE, here: null, filled: null };
const BASE = {
  invitationId: "i1",
  askedAt: "2026-12-22T20:00:00.000Z",
  askedBy: { userId: "maya", name: "Maya", inCrew: true },
  crew: BRIEF,
  fromGameId: null,
};
const PUZZLE = { ...BASE, kind: "puzzle", game: GAME, wait: null, toast: true };
const QUESTION = {
  ...BASE,
  kind: "crew",
  game: null,
  wait: null,
  fromGameId: "g1",
};
const WAIT = {
  ...BASE,
  invitationId: "i9",
  kind: "wait",
  game: null,
  wait: {
    waitingRoomId: "r1",
    size: 15,
    level: "medium",
    words: null,
    here: ["maya"],
  },
};
const SOLVED = {
  ...BASE,
  kind: "puzzle",
  game: GAME,
  wait: null,
  how: "solved",
  solve: { seconds: null, by: ["maya"], others: 0 },
};
const INVITATIONS = {
  waiting: [
    { ...WAIT, toast: true },
    { ...PUZZLE, invitationId: "i2", game: { ...GAME, filled: "third" } },
    PUZZLE,
    { ...QUESTION, toast: false },
  ],
  passed: [
    { ...WAIT, keptUntil: null },
    { ...QUESTION, keptUntil: "2027-01-21T20:00:00.000Z" },
  ],
  ended: [
    SOLVED,
    {
      ...BASE,
      kind: "puzzle",
      game: GAME,
      wait: null,
      how: "closed",
      closedBy: null,
    },
    { ...QUESTION, how: "crewGone", askedBy: null },
  ],
  notices: [
    { kind: "quiet", crew: BRIEF },
    { kind: "removed", crew: { crewId: "min", name: null } },
  ],
};

describe("reading answers (PROTOCOL.md section 12d)", () => {
  it("reads each as it was sent", () => {
    expect(readCrewList({ crews: [CREW] })).toEqual({ crews: [CREW] });
    expect(readCrewPage(PAGE)).toEqual(PAGE);
    expect(readCrewTiles(TILES)).toEqual(TILES);
    expect(readCrewAnswer({ crew: CREW })).toEqual(CREW);
    expect(readCrewLink({ link: PAGE.link })).toBe(PAGE.link);
    expect(readCrewLinkView(LINK_VIEW)).toEqual(LINK_VIEW);
    expect(readInvitations(INVITATIONS)).toEqual(INVITATIONS);
    expect(readJoinedInvitation({ crewId: "sun" })).toEqual({ crewId: "sun" });
    expect(readJoinedInvitation({ gameId: "g2", role: "solver" })).toEqual({
      gameId: "g2",
      role: "solver",
    });
  });

  it("reads which crew has the puzzle, and none, and tells a server that does not say from both", () => {
    const puzzleIn = { ...BRIEF, canRemovePuzzle: true };
    expect(readCrewAndPuzzle({ crew: CREW, puzzleIn })).toEqual({
      crew: CREW,
      puzzleIn,
    });
    expect(readCrewAndPuzzle({ crew: CREW, puzzleIn: null })?.puzzleIn).toBe(
      null,
    );
    expect(readCrewAndPuzzle({ crew: CREW })?.puzzleIn).toBe(undefined);
    expect(readCrewAndPuzzle({ crew: CREW, puzzleIn: 3 })).toBeNull();
  });

  it("reads a server that does not say whether the reader may remove a puzzle as no", () => {
    const games = [{ ...PAGE.games[0], canRemovePuzzle: undefined }];
    expect(readCrewGames({ ...PAGE, games })?.games[0]?.canRemovePuzzle).toBe(
      false,
    );
    expect(
      readCrewAndPuzzle({ crew: CREW, puzzleIn: BRIEF })?.puzzleIn,
    ).toEqual({ ...BRIEF, canRemovePuzzle: false });
  });

  it("a tile whose squares point at nobody, or are not the grid's, is dropped alone", () => {
    for (const wrong of [
      { squares: [2, null] },
      { squares: [1] },
      { squares: ["A", null] },
      { order: [2] },
      { people: [{ userId: "maya", slot: 0 }, null] },
      { people: [{ userId: "maya", slot: SLOT_COUNT }] },
      { at: { x: 0.5, y: 1 } },
      { stone: { x: 0.5, y: 12 } },
      { lead: { kind: "closer", by: [2], cell: 0 } },
      { lead: { kind: "closer", by: [], cell: 2 } },
    ])
      expect(
        readCrewTiles({ ...TILES, tiles: [{ ...TILE, ...wrong }, TILE] })
          ?.tiles,
      ).toEqual([TILE]);
  });

  it("reads an answer from before stones as having none, and not as an empty floor", () => {
    const older = { ...TILES, stones: undefined };
    const tile = { ...TILE, stone: undefined };
    expect(readCrewTiles({ ...older, tiles: [tile] })).toEqual({
      ...TILES,
      tiles: [{ ...TILE, stone: null }],
      stones: null,
    });
    expect(readCrewTiles({ ...TILES, stones: [] })?.stones).toEqual([]);
  });

  it("reads a stone from a server that does not say which puzzle it is", () => {
    const [first, second] = TILES.stones;
    const older = { ...first, gameId: undefined };
    expect(
      readCrewTiles({ ...TILES, stones: [older, second] })?.stones,
    ).toEqual([{ ...first, gameId: null }, second]);
  });

  it("an invitation is an ordinary one where nothing is said of how full the board is, or nothing it knows", () => {
    for (const filled of [undefined, null, "sevenEighths", 0.4, ["third"]])
      expect(
        readInvitations({
          ...INVITATIONS,
          waiting: [{ ...PUZZLE, game: { ...GAME, filled } }],
        })?.waiting,
      ).toEqual([PUZZLE]);
  });

  it("reads a tile from before titles as having none", () => {
    const older = { ...TILE, lead: undefined };
    expect(readCrewTiles({ ...TILES, tiles: [older] })?.tiles).toEqual([
      { ...TILE, lead: null },
    ]);
  });

  it("reads a server that does not say whom the caller asked as having said nobody", () => {
    const older = { ...CREW, you: { invitations: "on" } };
    expect(readCrewAnswer({ crew: older })?.you).toEqual({
      invitations: "on",
      asked: [],
    });
  });

  it("drops a row it cannot read and keeps the rest, as a newer server may send one (section 14)", () => {
    const newer = {
      waiting: [{ ...PUZZLE, kind: "tournament" }, PUZZLE],
      passed: [{ ...QUESTION, keptUntil: "soon" }],
      ended: [
        { ...SOLVED, how: "moved" },
        { ...QUESTION, how: "solved" },
        SOLVED,
      ],
      notices: [{ kind: "birthday", crew: BRIEF }],
    };
    expect(readInvitations(newer)).toEqual({
      waiting: [PUZZLE],
      passed: [],
      ended: [SOLVED],
      notices: [],
    });
  });

  it("a removed person's notice carries nobody's name, whatever was sent", () => {
    const notices = [{ kind: "removed", crew: BRIEF }];
    expect(readInvitations({ ...INVITATIONS, notices })?.notices).toEqual([
      { kind: "removed", crew: { crewId: "sun", name: null } },
    ]);
  });

  it("the link's page has no ids and no pictures to pass on", () => {
    const people = [{ ...MAYA, firstName: "Maya" }];
    expect(readCrewLinkView({ ...LINK_VIEW, people })?.people).toEqual([
      { name: "Maya", slot: 0 },
    ]);
  });

  it("the link's page from a server that sends only firstName still has its names", () => {
    const people = [
      { firstName: "Maya", slot: 0 },
      { firstName: null, slot: 3 },
    ];
    expect(readCrewLinkView({ ...LINK_VIEW, people })?.people).toEqual([
      { name: "Maya", slot: 0 },
      { name: null, slot: 3 },
    ]);
  });

  it("a slot is one of the roster's", () => {
    for (const slot of [-1, SLOT_COUNT, 0.5, "3", null]) {
      const people = [{ name: "Maya", slot }];
      expect(readCrewLinkView({ ...LINK_VIEW, people })?.people).toEqual([]);
    }
  });

  it("a puzzle being made: its waiting room, its size and level, and words only where they may be read", () => {
    const making = {
      waitingRoomId: "r1",
      askedBy: "maya",
      askedAt: "2026-12-24T20:00:00.000Z",
      size: 9,
      level: "easy",
      words: "a bird that coos",
      here: [],
      inRoom: true,
    };
    const crew = { ...CREW, making: [making] };
    expect(readCrewAnswer({ crew })?.making).toEqual([making]);
    // One that does not read is dropped alone.
    const bad = [{ ...making, size: 11 }, making];
    expect(readCrewAnswer({ crew: { ...CREW, making: bad } })?.making).toEqual([
      making,
    ]);
  });

  it("reads a server from before puzzles were made for a crew as making none, and Slop having made nothing", () => {
    const older = Object.fromEntries(
      Object.entries(CREW).filter(([key]) => key !== "making"),
    );
    const on = [{ ...CREW.on[0], slop: undefined }];
    expect(readCrewAnswer({ crew: { ...older, on } })).toEqual(CREW);
  });

  it("a crew's puzzle Slop made says who asked and the words for this reader", () => {
    const slop = {
      askId: "a1",
      level: "hard",
      askedBy: { userId: "maya", name: "Maya" },
      words: null,
      wordsPrivate: true,
    };
    const on = [{ ...CREW.on[0], slop }];
    expect(readCrewAnswer({ crew: { ...CREW, on } })?.on[0]?.slop).toEqual(
      slop,
    );
    const games = [{ ...PAGE.games[0], slop }];
    expect(readCrewGames({ ...PAGE, games })?.games[0]?.slop).toEqual(slop);
  });

  it("a puzzle being made is never over in the list: a row like that is dropped alone", () => {
    const ended = [{ ...WAIT, how: "solved", solve: SOLVED.solve }, SOLVED];
    expect(readInvitations({ ...INVITATIONS, ended })?.ended).toEqual([SOLVED]);
  });

  it("a puzzle being made with no waiting room, or one that never says who is there, does not read", () => {
    for (const wait of [
      null,
      { ...WAIT.wait, here: null },
      { ...WAIT.wait, level: "spicy" },
    ]) {
      const waiting = [{ ...WAIT, wait, toast: true }, PUZZLE];
      expect(readInvitations({ ...INVITATIONS, waiting })?.waiting).toEqual([
        PUZZLE,
      ]);
    }
  });

  it("joining a puzzle still being made answers with its waiting room", () => {
    expect(readJoinedInvitation({ waitingRoomId: "r1" })).toEqual({
      waitingRoomId: "r1",
    });
  });

  it("an answer of the wrong shape is null, never a throw", () => {
    const readers = [
      readCrewList,
      readCrewPage,
      readCrewGames,
      readCrewAnswer,
      readCrewAndPuzzle,
      readCrewLink,
      readCrewLinkView,
      readInvitations,
      readJoinedInvitation,
    ];
    for (const read of readers) {
      for (const value of [null, undefined, 3, "crew", [], {}, [CREW]]) {
        expect(read(value)).toBeNull();
      }
    }
  });
});

describe("reading requests (PROTOCOL.md section 12d)", () => {
  it("POST /crews: a crew of one, or people from a finished room", () => {
    expect(readMakeCrew({})).toEqual({});
    expect(readMakeCrew({ name: null })).toEqual({ name: null });
    expect(
      readMakeCrew({ fromGameId: "g1", people: ["theo", "priya", "theo"] }),
    ).toEqual({ fromGameId: "g1", people: ["theo", "priya"] });
    // Nobody can be asked from nowhere: that is how a stranger would be.
    expect(readMakeCrew({ people: ["theo"] })).toBeNull();
    for (const bad of [null, [], { name: 3 }, { people: "theo" }]) {
      expect(readMakeCrew(bad)).toBeNull();
    }
  });

  it("POST /crews/{id}/people: people from a finished room, or nobody", () => {
    expect(
      readAddPeople({ fromGameId: "g1", people: ["oskar", "oskar"] }),
    ).toEqual({ fromGameId: "g1", people: ["oskar"] });
    // The room joins the crew's puzzles and nobody is asked.
    expect(readAddPeople({ fromGameId: "g1", people: [] })).toEqual({
      fromGameId: "g1",
      people: [],
    });
    for (const bad of [
      null,
      {},
      { people: ["oskar"] },
      { fromGameId: "g1" },
      { fromGameId: "g1", people: "oskar" },
      { fromGameId: 1, people: [] },
    ]) {
      expect(readAddPeople(bad)).toBeNull();
    }
  });

  it("PATCH /crews/{id}: null takes the name off, and leaving it out does not", () => {
    expect(readNameCrew({ name: "Sunday crew" })).toEqual({
      name: "Sunday crew",
    });
    expect(readNameCrew({ name: null })).toEqual({ name: null });
    expect(readNameCrew({})).toBeNull();
  });

  it("PATCH /crews/{id}/me: one thing at a time, and quiet is not something to ask for", () => {
    expect(readCrewMe({ invitations: "muted" })).toEqual({
      invitations: "muted",
    });
    expect(readCrewMe({ seen: "removed" })).toEqual({ seen: "removed" });
    for (const bad of [
      {},
      { invitations: "quiet" },
      { invitations: "on", seen: "quiet" },
      { seen: true },
    ]) {
      expect(readCrewMe(bad)).toBeNull();
    }
  });

  it("PATCH /invitations/{id}: the four marks, exactly", () => {
    for (const mark of ["passed", "waiting", "aside", "told"]) {
      expect(readMarkInvitation({ mark })).toEqual({ mark });
    }
    expect(readMarkInvitation({ mark: "Passed" })).toBeNull();
    expect(readMarkInvitation({})).toBeNull();
  });

  it("a crew link's secret is 22 characters of base64url", () => {
    expect(readJoinCrew({ token: "x" })).toEqual({ token: "x" });
    expect(readJoinCrew({})).toBeNull();
    expect(isCrewToken("abcdefghijklmnopqrst-_")).toBe(true);
    // A room's invite code is not one, nor is a share link's 43 characters.
    for (const no of ["23456789", "a".repeat(43), "a".repeat(21) + "\n", ""]) {
      expect(isCrewToken(no)).toBe(false);
    }
  });
});

describe("crews error codes (PROTOCOL.md section 12d)", () => {
  it("are the ten the table lists", () => {
    expect(CREW_ERRORS).toEqual({
      CREW_NOT_FOUND: 404,
      CREW_LINK_NOT_FOUND: 404,
      INVITATION_NOT_FOUND: 404,
      CREW_KEPT: 409,
      GAME_ENDED: 409,
      INVITATION_ENDED: 409,
      CREW_LINK_REPLACED: 410,
      NOT_TOGETHER: 422,
      CREW_FULL: 422,
      CREW_LIMIT: 422,
    });
  });
});
