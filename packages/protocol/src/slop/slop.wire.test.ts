// The Slop wire (PROTOCOL.md section 12e). First what may not be in it: INV-6 here means no letter and no
// clue before the game, for people about to solve the puzzle, one of whom asked for it. The branded
// letters are checked with every other payload's, in ../inv6-no-solution-leak.test.ts. Then the readers.
import { describe, expect, it } from "vitest";
import { slopWait } from "./wait";
import type { WaitFacts } from "./wait";
import {
  isSlopToken,
  readAskSlop,
  readGameSlop,
  readJoinedSlop,
  readSlopAskChange,
  readSlopAsking,
  readSlopLink,
  readSlopStart,
  readSlopWait,
  readSlopWall,
} from "./read";
import { SLOP_ERRORS } from "./wire";
import type {
  GameSlop,
  JoinedSlop,
  SlopAsking,
  SlopErrorBody,
  SlopLinkView,
  SlopWait,
  SlopWall,
} from "./wire";

// --- INV-6, checked by `pnpm typecheck` ---

/** Every answer a Slop route gives, and what Slop adds to a room's. */
type Answers =
  | SlopWait
  | SlopLinkView
  | JoinedSlop
  | SlopAsking
  | SlopWall
  | GameSlop
  | SlopErrorBody;

/** Every field name in T, at any depth. */
type FieldsIn<T> = T extends string | number | boolean | null | undefined
  ? never
  : T extends readonly (infer U)[]
    ? FieldsIn<U>
    : { [K in keyof T]-?: K | FieldsIn<T[K]> }[keyof T];

/**
 * All a Slop answer may hold. A new field fails to compile until it is written here, which is the moment
 * to ask whether someone about to solve the puzzle may read it.
 */
type Allowed =
  // people
  | ("userId" | "name" | "avatarUrl" | "people" | "host" | "here" | "start")
  | ("askedBy" | "slot")
  // an ask
  | ("ask" | "askId" | "size" | "level" | "askedAt" | "usuallySeconds")
  | ("state" | "why" | "ahead" | "words" | "wordsPrivate" | "namesSomeone")
  // what is made of it: lines that were checked against the answers, black squares, and a count
  | ("title" | "idea" | "turned" | "tries" | "n" | "mask" | "entries")
  // where it is
  | ("waitingRoomId" | "link" | "gameId" | "puzzleId")
  // the wall
  | (
      | "can"
      | "nextAt"
      | "left"
      | "running"
      | "pictures"
      | "nextBefore"
      | "madeAt"
      | "from"
    )
  | ("onWall" | "played" | "room" | "painting" | "squares")
  // the waiting room's crew, for a reader in it
  | ("crew" | "crewId" | "joinedAt" | "asked")
  // errors
  | ("error" | "message" | "how" | "no");

/** The fields that hold a letter, a clue or a room's code elsewhere on the wire, for the control. */
type Forbidden =
  | (
      | "inviteCode"
      | "code"
      | "token"
      | "solution"
      | "data"
      | "document"
      | "work"
    )
  | ("cells" | "board" | "value" | "values" | "v" | "events" | "answers")
  | ("clues" | "clue" | "text" | "runs" | "across" | "down" | "answer");

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

const closedList: Same<FieldsIn<Answers>, Allowed> = true;
const nothingForbidden: Same<
  Extract<FieldsIn<Answers>, Forbidden>,
  never
> = true;
// The facts an answer is made from have nowhere to put one either.
const nothingForbiddenIn: Same<
  Extract<FieldsIn<WaitFacts>, Forbidden>,
  never
> = true;
// The checks bite: a field added at any depth is seen.
type Leaky = { ask: { entries: readonly { clue: string }[] } };
const control: Same<Extract<FieldsIn<Leaky>, Forbidden>, "clue"> = true;

const MASK = [
  "....#....",
  "....#....",
  "....#....",
  "........#",
  "###...###",
  "#........",
  "....#....",
  "....#....",
  "....#....",
];
const FACTS: WaitFacts = {
  now: "2026-12-22T20:01:00.000Z",
  reader: "ivo",
  waitingRoomId: "r1",
  link: "https://crossy.party/slop/AAAAAAAAAAAAAAAAAAAAAA",
  host: "mara",
  gameId: null,
  people: [
    {
      userId: "ivo",
      name: "Ivo",
      avatarUrl: null,
      joinedAt: "2026-12-22T20:00:30.000Z",
      seenAt: "2026-12-22T20:01:00.000Z",
      start: { askId: "a1", cell: 0 },
    },
  ],
  ask: {
    askId: "a1",
    askedAt: "2026-12-22T20:00:00.000Z",
    size: 9,
    level: "medium",
    words: "a pigeon's five year plan",
    wordsPrivate: null,
    ended: null,
    ahead: 0,
  },
  making: {
    state: "grid",
    checked: true,
    namesSomeone: false,
    title: "Coo d'État",
    idea: "A pigeon with goals.",
    turned: null,
    tries: [{ n: 1, mask: MASK }],
    mask: null,
    failed: null,
  },
  usuallySeconds: 70,
};
const WAIT = slopWait(FACTS);
const LINK: SlopLinkView = {
  state: "waiting",
  host: "Mara",
  people: ["Mara", null],
  title: null,
  words: null,
  wordsPrivate: true,
};
const SQUARES = Array.from({ length: 81 }, (_, i) => (i % 3 === 2 ? null : 0));
const ASKING: SlopAsking = {
  can: false,
  why: "dayFull",
  nextAt: "2026-12-23T20:00:00.000Z",
  left: 0,
};
const WALL: SlopWall = {
  ask: { can: false, why: "running", nextAt: null, left: 2 },
  running: "r1",
  pictures: [
    {
      askId: "a0",
      puzzleId: "p0",
      title: "Shrimp Law",
      mask: MASK,
      size: 9,
      level: "easy",
      madeAt: "2026-12-21T20:00:00.000Z",
      askedBy: { userId: "mara", name: "Mara" },
      words: null,
      wordsPrivate: true,
      from: "room",
      onWall: true,
      played: 2,
      room: {
        gameId: "g0",
        painting: {
          people: [{ userId: "ivo", name: "Ivo", slot: 3 }],
          squares: SQUARES,
        },
      },
    },
  ],
  nextBefore: null,
};
const OF_GAME: GameSlop = {
  askId: "a0",
  level: "easy",
  askedBy: null,
  words: null,
  wordsPrivate: false,
};

/** A letter and a clue at every depth of a value, under every name they could have. */
const plant = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(plant)
    : v !== null && typeof v === "object"
      ? {
          ...Object.fromEntries(
            Object.entries(v).map(([k, x]) => [k, plant(x)]),
          ),
          work: { words: ["QQQQ7777"], rows: ["QQQQ7777"] },
          letters: "QQQQ7777",
          document: { squares: ["QQQQ7777"] },
          clues: { across: [{ text: "QQQQ7777" }] },
          inviteCode: "QQQQ7777",
        }
      : v;

describe("INV-6: a Slop answer has nowhere to put a letter, a clue or a room's code", () => {
  it("INV-6: the closed list of fields compiles, and holds none of the forbidden ones", () => {
    // `pnpm typecheck` is the check. These keep the symbols alive.
    expect([
      closedList,
      nothingForbidden,
      nothingForbiddenIn,
      control,
    ]).not.toContain(false);
  });

  it("INV-6: a whole row of the maker's handed over by mistake says nothing more", () => {
    for (const reader of ["ivo", "mara"]) {
      const facts = { ...FACTS, reader };
      const got = slopWait(plant(facts) as WaitFacts);
      expect(got).toEqual(slopWait(facts));
      expect(JSON.stringify(got)).not.toContain("QQQQ7777");
    }
  });

  it("INV-6: a letter or a clue in an answer goes no further than the reader", () => {
    for (const [read, answer] of [
      [readSlopWait, WAIT],
      [readSlopLink, LINK],
      [readSlopWall, WALL],
      [readSlopAsking, ASKING],
      [readGameSlop, OF_GAME],
    ] as const) {
      const got = read(plant(answer));
      expect(got).toEqual(answer);
      expect(JSON.stringify(got)).not.toContain("QQQQ7777");
    }
  });

  it("INV-6: a pattern with anything but squares in it does not read", () => {
    const lettered = ["CATS#PLAN", ...MASK.slice(1)];
    const ask = {
      ...WAIT.ask,
      tries: [
        { n: 1, mask: lettered },
        { n: 2, mask: MASK },
      ],
      mask: lettered,
      entries: 30,
    };
    const got = readSlopWait({ ...WAIT, ask })!.ask;
    expect(got.tries).toEqual([{ n: 2, mask: MASK }]);
    expect([got.mask, got.entries]).toEqual([null, null]);
    const pictures = [{ ...WALL.pictures[0], mask: lettered }];
    expect(readSlopWall({ ...WALL, pictures })?.pictures).toEqual([]);
  });

  it("INV-6: a painting holds places in a list of people, and a letter is not one", () => {
    const [picture] = WALL.pictures;
    const painting = picture!.room!.painting!;
    for (const squares of [
      SQUARES.map((s) => (s === null ? null : "Q")),
      SQUARES.map((s) => (s === null ? null : 1)),
      SQUARES.slice(1),
    ]) {
      const room = { gameId: "g0", painting: { ...painting, squares } };
      const got = readSlopWall({ ...WALL, pictures: [{ ...picture, room }] });
      expect(got?.pictures[0]?.room).toEqual({ gameId: "g0", painting: null });
    }
  });
});

describe("the whole answer", () => {
  it("gives a friend and the person who asked the same, but for the words", () => {
    const kept = { ...FACTS, ask: { ...FACTS.ask, wordsPrivate: true } };
    const mara = slopWait({ ...kept, reader: "mara" });
    const ivo = slopWait({ ...kept, reader: "ivo" });
    expect(ivo.ask.words).toBeNull();
    expect({ ...mara, ask: { ...mara.ask, words: null } }).toEqual(ivo);
  });

  it("shows a starting square only while the pattern it was picked on is up", () => {
    expect(WAIT.people[0]!.start).toBeNull();
    const making = { ...FACTS.making!, state: "clues" as const, mask: MASK };
    expect(slopWait({ ...FACTS, making }).people[0]!.start).toBe(0);
    const ask = { ...FACTS.ask, ended: "stopped" as const };
    expect(slopWait({ ...FACTS, making, ask }).people[0]!.start).toBeNull();
  });
});

describe("reading answers (PROTOCOL.md section 12e)", () => {
  it("reads each as it was sent", () => {
    expect(readSlopWait(WAIT)).toEqual(WAIT);
    expect(readSlopLink(LINK)).toEqual(LINK);
    expect(readSlopWall(WALL)).toEqual(WALL);
    expect(readSlopAsking(ASKING)).toEqual(ASKING);
    expect(readGameSlop(OF_GAME)).toEqual(OF_GAME);
    expect(readJoinedSlop({ waitingRoomId: "r1" })).toEqual({
      waitingRoomId: "r1",
    });
    expect(readJoinedSlop({ gameId: "g1" })).toEqual({ gameId: "g1" });
  });

  it("a state it has never heard of reads as the first, as a newer server may send one (section 14)", () => {
    const ask = { ...WAIT.ask, state: "varnishing", why: "tired" };
    expect(readSlopWait({ ...WAIT, ask })?.ask).toMatchObject({
      state: "words",
      why: null,
    });
  });

  it("the waiting room's crew is read when there is one, and an older server's silence is none", () => {
    const crew = {
      crewId: "sun",
      name: "Sunday crew",
      people: [
        {
          userId: "ivo",
          name: "Ivo",
          avatarUrl: null,
          slot: 2,
          joinedAt: "2026-12-01T19:00:00.000Z",
          asked: false,
        },
      ],
    };
    expect(slopWait({ ...FACTS, crew }).crew).toEqual(crew);
    expect(WAIT.crew).toBeNull();
    expect(readSlopWait({ ...WAIT, crew })?.crew).toEqual(crew);
    const older = Object.fromEntries(
      Object.entries(WAIT).filter(([key]) => key !== "crew"),
    );
    expect(readSlopWait(older)).toEqual(WAIT);
    // A crew that does not read is no crew, and the wait still shows.
    expect(readSlopWait({ ...WAIT, crew: { crewId: 3 } })).toEqual(WAIT);
  });

  it("a reason not to ask that it has never heard of is still a no", () => {
    const ask = { can: false, why: "somethingNew", nextAt: null, left: null };
    expect(readSlopWall({ ...WALL, ask })?.ask).toEqual(ask);
  });

  it("the link's page has no ids and no pictures to pass on", () => {
    const people = ["Mara", { userId: "ivo", firstName: "Ivo" }, null];
    expect(readSlopLink({ ...LINK, people })?.people).toEqual(["Mara", null]);
  });

  it("an answer of the wrong shape is null, never a throw", () => {
    for (const read of [
      readSlopWait,
      readSlopLink,
      readSlopWall,
      readSlopAsking,
      readGameSlop,
      readJoinedSlop,
    ])
      for (const value of [null, undefined, 3, "slop", [], {}, [WAIT]])
        expect(read(value)).toBeNull();
  });
});

describe("reading requests (PROTOCOL.md section 12e)", () => {
  const ASK = { words: "shrimp law", size: 15, level: "hard" };

  it("POST /slop/rooms: two sizes, three levels, and words that are judged later", () => {
    expect(readAskSlop(ASK)).toEqual(ASK);
    expect(readAskSlop({ ...ASK, words: "" })).toEqual({ ...ASK, words: "" });
    for (const bad of [
      { ...ASK, size: 11 },
      { ...ASK, size: "15" },
      { ...ASK, level: "Hard" },
      { ...ASK, words: 3 },
      { ...ASK, wordsPrivate: "yes" },
      null,
    ])
      expect(readAskSlop(bad)).toBeNull();
  });

  it("POST /slop/rooms: a crew may be named, as an id", () => {
    expect(readAskSlop({ ...ASK, crewId: "sun" })).toEqual({
      ...ASK,
      crewId: "sun",
    });
    expect(readAskSlop({ ...ASK, crewId: 3 })).toBeNull();
    expect(readAskSlop({ ...ASK, crewId: null })).toBeNull();
  });

  it("POST /slop/rooms: a switch left off is no choice, so words that name someone are still kept", () => {
    expect(readAskSlop({ ...ASK, wordsPrivate: true })).toEqual({
      ...ASK,
      wordsPrivate: true,
    });
    expect(readAskSlop({ ...ASK, wordsPrivate: false })).toEqual(ASK);
  });

  it("PATCH /slop/asks/{id}: off is a choice here", () => {
    expect(readSlopAskChange({ wordsPrivate: false })).toEqual({
      wordsPrivate: false,
    });
    expect(readSlopAskChange({ onWall: false, inHouse: true })).toEqual({
      onWall: false,
      inHouse: true,
    });
    for (const bad of [{}, { onWall: null }, { words: "ham" }, []])
      expect(readSlopAskChange(bad)).toBeNull();
  });

  it("PATCH /slop/rooms/{id}/me: a square, or null to take it back", () => {
    expect(readSlopStart({ start: 17 })).toEqual({ start: 17 });
    expect(readSlopStart({ start: null })).toEqual({ start: null });
    for (const bad of [{}, { start: -1 }, { start: 1.5 }, { start: "1" }])
      expect(readSlopStart(bad)).toBeNull();
  });

  it("a waiting room's secret is 22 characters of base64url", () => {
    expect(isSlopToken("abcdefghijklmnopqrst-_")).toBe(true);
    for (const no of ["23456789", "a".repeat(43), "a".repeat(21) + "\n", ""])
      expect(isSlopToken(no)).toBe(false);
  });
});

describe("Slop error codes (PROTOCOL.md section 12e)", () => {
  it("are the eight the table lists", () => {
    expect(SLOP_ERRORS).toEqual({
      SLOP_NOT_FOUND: 404,
      SLOP_LINK_NOT_FOUND: 404,
      SLOP_RUNNING: 409,
      SLOP_OVER: 409,
      SLOP_WORDS: 422,
      SLOP_DAY_FULL: 429,
      SLOP_BUSY: 503,
      SLOP_CLOSED: 503,
    });
  });
});
