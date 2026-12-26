// The endgame's two reads and what the surface makes of their answers
// (design/post-game/ENDGAME.md sections 3 and 7). The gates are the server's; these hold the
// device to the states that follow from each answer, and INV-6's corollary on this side: the
// keystrokes are shown only when the server served them.
import { describe, expect, it } from "vitest";
import type { Bearer } from "../net/authedFetch";
import {
  endgameData,
  fetchKeystrokes,
  fetchPicks,
  readKeystrokes,
  isBeat,
  readPicks,
  readPicksBody,
} from "./wire";
import type { KeystrokesResponse, RouteResult, WirePick } from "./wire";

const bearer: Bearer = {
  getToken: () => Promise.resolve("t"),
  refresh: () => Promise.resolve(null),
};

const LOG: KeystrokesResponse = {
  durationSeconds: 3.1,
  events: [
    {
      cell: 34,
      userId: "u1",
      value: "S",
      atSeconds: 0,
      correct: true,
      first: true,
    },
    {
      cell: 35,
      userId: "u2",
      value: "Q",
      atSeconds: 1.4,
      correct: false,
      first: false,
    },
    {
      cell: 35,
      userId: "u2",
      value: null,
      atSeconds: 3.1,
      correct: false,
      first: false,
    },
  ],
  rows: [{ event: 0, clues: [{ number: 17, direction: "across" }] }],
};

const PICK: WirePick = {
  slot: "opening",
  kind: "first-square",
  atSeconds: 0,
  playFromSeconds: 0,
  cells: [34],
  sentences: [
    {
      key: "opening.square",
      args: {
        user: { user: "u1" },
        clue: { clue: { number: 17, direction: "across" } },
      },
    },
  ],
};

function respond(
  status: number,
  body: unknown,
): (input: string, init?: RequestInit) => Promise<Response> {
  return () =>
    Promise.resolve(
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      }),
    );
}

const noSleep = (): Promise<void> => Promise.resolve();

describe("reading the keystrokes route", () => {
  it("takes a well-formed log as it is", () => {
    expect(readKeystrokes(LOG)).toEqual(LOG);
  });

  it("refuses a body that is not the log's shape, whole", () => {
    expect(readKeystrokes(null)).toBeNull();
    expect(readKeystrokes({})).toBeNull();
    expect(readKeystrokes({ ...LOG, events: "many" })).toBeNull();
    expect(
      readKeystrokes({ ...LOG, events: [{ ...LOG.events[0], cell: "34" }] }),
    ).toBeNull();
    expect(
      readKeystrokes({ ...LOG, events: [{ ...LOG.events[0], value: 7 }] }),
    ).toBeNull();
    // A row that points past the log, or names a direction no grid has.
    expect(
      readKeystrokes({ ...LOG, rows: [{ event: 9, clues: [] }] }),
    ).toBeNull();
    expect(
      readKeystrokes({
        ...LOG,
        rows: [{ event: 0, clues: [{ number: 1, direction: "up" }] }],
      }),
    ).toBeNull();
  });

  it("refuses a clock that steps back, which a device cannot land in order", () => {
    const back = LOG.events.map((e, i) =>
      i === 2 ? { ...e, atSeconds: 1 } : e,
    );
    expect(readKeystrokes({ ...LOG, events: back })).toBeNull();
  });
});

describe("reading the keystrokes route's reactions (PROTOCOL.md section 12; D34)", () => {
  const reaction = {
    afterEvent: 1,
    atSeconds: 2,
    userId: "u2",
    emoji: "🔥",
    cell: 35,
    count: 4,
  };

  it("reads reactions when sent, and a room without them has none", () => {
    expect(readKeystrokes({ ...LOG, reactions: [reaction] })).toEqual({
      ...LOG,
      reactions: [reaction],
    });
    expect(readKeystrokes(LOG)).not.toHaveProperty("reactions");
  });

  it("drops a reaction it cannot read, one by one, and never the play", () => {
    const bad = [
      { ...reaction, afterEvent: 3 }, // past the last keystroke
      { ...reaction, afterEvent: -2 },
      { ...reaction, atSeconds: -1 },
      { ...reaction, emoji: "" },
      { ...reaction, cell: "35" },
      { ...reaction, count: 0 },
      { ...reaction, userId: null },
      "noise",
    ];
    const read = readKeystrokes({ ...LOG, reactions: [...bad, reaction] });
    expect(read?.events).toEqual(LOG.events);
    expect(read?.reactions).toEqual([reaction]);
  });

  it("reads a reaction before the first keystroke and the curtain call after the last", () => {
    const before = { ...reaction, afterEvent: -1, atSeconds: 0 };
    const curtain = { ...reaction, afterEvent: 2, atSeconds: 5.5 };
    expect(
      readKeystrokes({ ...LOG, reactions: [before, curtain] })?.reactions,
    ).toEqual([before, curtain]);
  });

  it("ignores a reactions field that is not a list", () => {
    expect(readKeystrokes({ ...LOG, reactions: "many" })).toEqual(LOG);
  });
});

describe("reading the picks route", () => {
  it("takes well-formed picks, in the order sent", () => {
    const later = { ...PICK, atSeconds: 9, kind: "last-square" };
    expect(readPicks({ pickerVersion: 0, picks: [PICK, later] })).toEqual([
      PICK,
      later,
    ]);
  });

  it("reads a beat's tier and every pick's short form; a pick without a tier, or with one it does not know, is full (version 3, additive)", () => {
    const short = { key: "toGo.squares", args: { count: { count: 10 } } };
    const [beat, odd, old] = readPicks({
      pickerVersion: 3,
      picks: [
        { ...PICK, tier: "beat", short },
        { ...PICK, tier: "aside", short: "a line" },
        PICK,
      ],
    })!;
    expect(beat).toEqual({ ...PICK, tier: "beat", short });
    expect(isBeat(beat!)).toBe(true);
    // An unknown tier is a full moment, and a short form that is not a sentence is none.
    expect(odd).toEqual(PICK);
    expect(isBeat(odd!)).toBe(false);
    expect(old).toEqual(PICK);
    expect(isBeat(old!)).toBe(false);
  });

  it("refuses a body with no list of picks", () => {
    expect(readPicks(null)).toBeNull();
    expect(readPicks({ pickerVersion: 0 })).toBeNull();
  });

  it("drops a pick it cannot read and keeps the rest", () => {
    const picks = readPicks({
      pickerVersion: 3,
      picks: [{ ...PICK, atSeconds: "soon" }, { ...PICK, cells: [1.5] }, PICK],
    });
    expect(picks).toEqual([PICK]);
  });

  it("keeps a pick whose sentences it cannot read, with none, so it keeps its row unsaid (log-rows.json)", () => {
    for (const sentences of [
      [{ key: 4, args: {} }],
      [PICK.sentences[0], { key: "silence.gap", args: [] }],
      "a sentence",
      undefined,
    ]) {
      const picks = readPicks({
        pickerVersion: 3,
        picks: [{ ...PICK, sentences }, PICK],
      });
      expect(picks, JSON.stringify(sentences)).toEqual([
        { ...PICK, sentences: [] },
        PICK,
      ]);
    }
  });

  it("keeps a pick of a kind and a slot it has never heard of", () => {
    const odd = { ...PICK, kind: "eclipse", slot: "weather" };
    expect(readPicks({ pickerVersion: 9, picks: [odd] })).toEqual([odd]);
  });
});

describe("fetching", () => {
  it("answers ok with the parsed body", async () => {
    const result = await fetchKeystrokes("https://api", "g1", bearer, {
      fetch: respond(200, LOG),
    });
    expect(result).toEqual({ status: "ok", data: LOG });
  });

  it("INV-6: a 403 on keystrokes is a later joiner, never retried and never an error", async () => {
    let calls = 0;
    const result = await fetchKeystrokes("https://api", "g1", bearer, {
      fetch: (...args) => {
        calls += 1;
        return respond(403, { error: "NOT_PARTICIPANT" })(...args);
      },
      sleep: noSleep,
    });
    expect(result).toEqual({ status: "forbidden" });
    expect(calls).toBe(1);
  });

  it("retries a 404, which a live finish meets for a beat, then gives up quietly", async () => {
    let calls = 0;
    const flaky = (input: string, init?: RequestInit): Promise<Response> => {
      calls += 1;
      return calls < 3
        ? respond(404, { error: "GAME_NOT_FOUND" })(input, init)
        : respond(200, { pickerVersion: 0, picks: [PICK] })(input, init);
    };
    expect(
      await fetchPicks("https://api", "g1", bearer, {
        fetch: flaky,
        sleep: noSleep,
      }),
    ).toEqual({
      status: "ok",
      data: { picks: [PICK], titles: [], personalities: [] },
    });
    expect(calls).toBe(3);

    calls = 0;
    const never = (input: string, init?: RequestInit): Promise<Response> => {
      calls += 1;
      return respond(404, {})(input, init);
    };
    expect(
      await fetchPicks("https://api", "g1", bearer, {
        fetch: never,
        sleep: noSleep,
      }),
    ).toEqual({ status: "absent" });
    expect(calls).toBe(3);
  });

  it("a failed fetch, a server error and a malformed body are all absent", async () => {
    const thrown = await fetchKeystrokes("https://api", "g1", bearer, {
      fetch: () => Promise.reject(new Error("offline")),
      sleep: noSleep,
    });
    const broken = await fetchKeystrokes("https://api", "g1", bearer, {
      fetch: respond(500, {}),
      sleep: noSleep,
    });
    const odd = await fetchKeystrokes("https://api", "g1", bearer, {
      fetch: respond(200, { events: 3 }),
      sleep: noSleep,
    });
    expect([thrown, broken, odd]).toEqual([
      { status: "absent" },
      { status: "absent" },
      { status: "absent" },
    ]);
  });

  it("asks each route by its path", async () => {
    const seen: string[] = [];
    const spy = (input: string, init?: RequestInit): Promise<Response> => {
      seen.push(input);
      return respond(500, {})(input, init);
    };
    await fetchKeystrokes("https://api", "a b", bearer, {
      fetch: spy,
      sleep: noSleep,
    });
    await fetchPicks("https://api", "a b", bearer, {
      fetch: spy,
      sleep: noSleep,
    });
    expect(seen).toEqual([
      "https://api/games/a%20b/keystrokes",
      "https://api/games/a%20b/picks",
    ]);
  });
});

const TITLE = {
  kind: "sprinter",
  userIds: ["u1"],
  atSeconds: 16,
  cells: [34, 35],
  name: { key: "sprinter.name", args: {} },
  line: {
    key: "sprinter.line",
    args: {
      count: { count: 14 },
      amount: { numeral: 14 },
      span: { duration: 28.4 },
    },
  },
};

describe("the picks body carries the room's titles (ENDGAME.md 5.9, section 7.2)", () => {
  it("reads the titles beside the picks, in the order sent", () => {
    expect(
      readPicksBody({
        pickerVersion: 3,
        picks: [PICK],
        titles: { reveal: [TITLE] },
      }),
    ).toEqual({ picks: [PICK], titles: [TITLE], personalities: [] });
  });

  it("a room stored before titles reads as none, and its picks stand", () => {
    expect(readPicksBody({ pickerVersion: 3, picks: [PICK] })).toEqual({
      picks: [PICK],
      titles: [],
      personalities: [],
    });
  });

  it("titles that are not the contract's shape cost no pick", () => {
    expect(
      readPicksBody({ picks: [PICK], titles: { reveal: [{ kind: 3 }] } }),
    ).toEqual({ picks: [PICK], titles: [], personalities: [] });
    expect(readPicksBody({ titles: { reveal: [TITLE] } })).toBeNull();
  });
});

describe("the states of ENDGAME.md section 3", () => {
  const ok = <T>(data: T): RouteResult<T> => ({ status: "ok", data });
  const body = (picks: WirePick[], titles: unknown[] = []) => ({
    picks,
    titles: titles as never[],
    personalities: [],
  });
  const forbidden = { status: "forbidden" } as const;
  const absent = { status: "absent" } as const;

  it("waits for both answers before it settles on a form", () => {
    expect(endgameData(null, null)).toEqual({ kind: "loading" });
    expect(endgameData(ok(LOG), null)).toEqual({ kind: "loading" });
    expect(endgameData(null, ok(body([PICK])))).toEqual({ kind: "loading" });
  });

  it("both routes answer: the play", () => {
    expect(endgameData(ok(LOG), ok(body([PICK])))).toEqual({
      kind: "play",
      keystrokes: LOG,
      picks: [PICK],
      titles: [],
      personalities: [],
    });
  });

  it("the titles ride with the picks, in the play and in the list", () => {
    expect(endgameData(ok(LOG), ok(body([PICK], [TITLE])))).toMatchObject({
      kind: "play",
      titles: [TITLE],
      personalities: [],
    });
    expect(endgameData(forbidden, ok(body([PICK], [TITLE])))).toMatchObject({
      kind: "list",
      titles: [TITLE],
      personalities: [],
    });
  });

  it("INV-6: a later joiner has picks and a 403 on keystrokes, and gets the list with no play", () => {
    expect(endgameData(forbidden, ok(body([PICK])))).toEqual({
      kind: "list",
      picks: [PICK],
      titles: [],
      personalities: [],
    });
  });

  it("the keystrokes fail for any other reason: still the list, since the picks are theirs", () => {
    expect(endgameData(absent, ok(body([PICK])))).toEqual({
      kind: "list",
      picks: [PICK],
      titles: [],
      personalities: [],
    });
  });

  it("neither route answers: the finished board at rest", () => {
    expect(endgameData(absent, absent)).toEqual({ kind: "rest" });
    expect(endgameData(forbidden, forbidden)).toEqual({ kind: "rest" });
    expect(endgameData(forbidden, absent)).toEqual({ kind: "rest" });
  });

  it("the keystrokes answer and the picks do not: the play, with word rows and no pick", () => {
    expect(endgameData(ok(LOG), absent)).toEqual({
      kind: "play",
      keystrokes: LOG,
      picks: [],
      titles: [],
      personalities: [],
    });
  });
});
