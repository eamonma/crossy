// The room as the TV's speaker hears it: a real store fed the wire's messages, read by watchRoom.
import type { Board, Participant, ServerMessage } from "@crossy/protocol";
import { describe, expect, it } from "vitest";
import { readNotes } from "@crossy/finish-sound";
import { boardById } from "../../domain/boards";
import { GameStore } from "../../store/gameStore";
import type { TvPhase } from "../tv/phase";
import {
  across,
  MAX_MARKS,
  phaseMoment,
  watchRoom,
  wordsFilled,
} from "./moments";
import type { Moment } from "./moments";

const puzzle = boardById("mini").puzzle;
const CELLS = puzzle.cols * puzzle.rows;
const OPEN = [...Array(CELLS).keys()].filter((c) => !puzzle.blocks.has(c));

function person(userId: string, role: Participant["role"] = "solver") {
  return {
    userId,
    displayName: userId,
    avatarUrl: null,
    color: "#e5484d",
    role,
    connected: true,
  };
}

function room(over: Partial<Board> = {}) {
  const store = new GameStore({ transport: { send() {} } });
  store.receive({
    type: "welcome",
    protocolVersion: 1,
    self: { userId: "tv", role: "host" },
    board: {
      seq: 1,
      status: "ongoing",
      firstFillAt: null,
      completedAt: null,
      abandonedAt: null,
      cells: Array.from({ length: CELLS }, () => ({ v: null, by: null })),
      checkedWrongCells: [],
      checkCount: 0,
      checkVote: null,
      participants: [person("tv", "host"), person("ada"), person("bo")],
      cursors: [],
      recentCommandIds: [],
      stats: null,
      ...over,
    },
  });
  let seq = (over.seq ?? 1) + 1;
  let now = 0;
  let phase: TvPhase = "solving";
  let reduced = false;
  const heard: { m: Moment; delay: number }[] = [];
  const watch = watchRoom(
    store,
    puzzle,
    {
      now: () => now,
      phase: () => phase,
      reduced: () => reduced,
    },
    (m, delay) => heard.push({ m, delay }),
  );
  const send = (m: ServerMessage) => store.receive(m);
  return {
    store,
    watch,
    heard,
    kinds: () => heard.map((h) => h.m.k),
    clear: () => heard.splice(0),
    at: (ms: number) => (now = ms),
    setPhase: (p: TvPhase) => {
      const was = phase;
      phase = p;
      watch.phaseChanged(was, p);
    },
    setReduced: (r: boolean) => (reduced = r),
    set(cell: number, value: string | null, by: string) {
      send({
        type: "cellSet",
        seq: seq++,
        cell,
        value,
        by,
        commandId: `c${seq}`,
        at: "2026-12-15T20:00:00Z",
      });
    },
    join(userId: string, role: Participant["role"] = "solver") {
      send({ type: "playerConnected", ...person(userId, role) });
    },
    drop(userId: string) {
      send({ type: "playerDisconnected", userId });
    },
    open(by: string) {
      const s = seq++;
      send({
        type: "checkVoteOpened",
        seq: s,
        by,
        electorate: ["ada", "bo", "cy"],
        needed: 2,
        expiresAt: "2026-12-15T20:01:00Z",
        commandId: `v${s}`,
        at: "2026-12-15T20:00:00Z",
      });
      return s;
    },
    cast(voteSeq: number, by: string, approve: boolean) {
      send({
        type: "checkVoteCast",
        seq: seq++,
        voteSeq,
        by,
        approve,
        commandId: `b${seq}`,
        at: "2026-12-15T20:00:00Z",
      });
    },
    close(voteSeq: number, outcome: "passed" | "failed", wrong: number[] = []) {
      send({
        type: "checkVoteClosed",
        seq: seq++,
        voteSeq,
        outcome,
        ...(outcome === "failed" ? { reason: "REJECTED" as const } : {}),
        at: "2026-12-15T20:00:00Z",
      });
      if (outcome === "passed")
        send({
          type: "puzzleChecked",
          seq: seq++,
          wrongCells: wrong,
          checkCount: 1,
          by: "ada",
          commandId: "chk",
          at: "2026-12-15T20:00:00Z",
        });
    },
  };
}

const keys = (heard: readonly { m: Moment }[]) =>
  heard.map((h) => h.m).filter((m) => m.k === "key");

describe("letters", () => {
  it("a letter placed is a key at its square's place across the board; the room's first says so", () => {
    const r = room();
    const [a, b] = OPEN as [number, number];
    r.set(a, "A", "ada");
    r.set(b, "B", "bo");
    expect(keys(r.heard)).toEqual([
      {
        k: "key",
        i: 0,
        x: across(a, puzzle.cols),
        erase: false,
        over: false,
        words: 0,
        first: true,
      },
      {
        k: "key",
        i: 1,
        x: across(b, puzzle.cols),
        erase: false,
        over: false,
        words: 0,
        first: false,
      },
    ]);
  });

  it("an erase is a key with erase; a letter over someone else's is over, over your own is not", () => {
    const r = room();
    const [a] = OPEN as [number];
    r.set(a, "A", "ada");
    r.set(a, "B", "ada");
    r.set(a, "C", "bo");
    r.set(a, null, "bo");
    expect(
      keys(r.heard).map((m) => m.k === "key" && [m.over, m.erase]),
    ).toEqual([
      [false, false],
      [false, false],
      [true, false],
      [false, true],
    ]);
  });

  it("filling a word's last square says how many words it filled", () => {
    const clue = puzzle.acrossClues[0]!;
    const r = room();
    for (const c of clue.cells.slice(0, -1)) r.set(c, "A", "ada");
    r.clear();
    r.set(clue.cells.at(-1)!, "A", "bo");
    const k = keys(r.heard)[0];
    expect(k?.k === "key" && k.words).toBeGreaterThanOrEqual(1);
  });

  it("wordsFilled counts the words a new letter completes, across and down", () => {
    const words = [
      [0, 1, 2],
      [0, 5, 10],
      [1, 6, 11],
    ];
    expect(wordsFilled(words, 0, new Set([1, 2, 5, 10]))).toBe(2);
    expect(wordsFilled(words, 0, new Set([1, 2]))).toBe(1);
    expect(wordsFilled(words, 0, new Set([1]))).toBe(0);
  });

  it("across puts the left column at -1 and the right at 1", () => {
    expect(across(0, 5)).toBe(-1);
    expect(across(4, 5)).toBe(1);
    expect(across(7, 5)).toBe(0);
  });

  it("a snapshot is a board found, not a letter heard: a resync makes no key", () => {
    const r = room();
    r.store.receive({
      type: "sync",
      board: {
        seq: 40,
        status: "ongoing",
        firstFillAt: "2026-12-15T20:00:00Z",
        completedAt: null,
        abandonedAt: null,
        cells: Array.from({ length: CELLS }, (_, i) =>
          OPEN.includes(i) ? { v: "A", by: "ada" } : { v: null, by: null },
        ),
        checkedWrongCells: [],
        checkCount: 0,
        checkVote: null,
        participants: [person("tv", "host"), person("ada")],
        cursors: [],
        recentCommandIds: [],
        stats: null,
      },
    });
    expect(keys(r.heard)).toEqual([]);
  });
});

describe("sound knows only what the screen shows", () => {
  it("the same moves with right or wrong letters sound the same: a letter is placed, never right", () => {
    const play = (letters: string) => {
      const r = room();
      const clue = puzzle.acrossClues[0]!;
      clue.cells.forEach((c, i) =>
        r.set(c, letters[i % letters.length]!, i % 2 ? "bo" : "ada"),
      );
      r.set(clue.cells[0]!, letters[1]!, "bo");
      r.set(clue.cells[1]!, null, "ada");
      return r.heard;
    };
    expect(play("QZXJV")).toEqual(play("CRANE"));
  });

  it("no moment carries a letter or anything a letter could be read from", () => {
    const r = room();
    r.join("cy");
    for (const c of OPEN) r.set(c, "Q", "ada");
    const v = r.open("ada");
    r.cast(v, "bo", true);
    r.close(v, "passed", [OPEN[0]!]);
    r.setPhase("finish");
    for (const { m } of r.heard) {
      for (const [field, value] of Object.entries(m))
        if (field !== "k") expect(typeof value, field).not.toBe("string");
    }
  });

  it("the finish is the screen's: it sounds when the TV shows the finish, never on the last letter", () => {
    const r = room();
    for (const c of OPEN) r.set(c, "A", "ada");
    expect(r.kinds()).not.toContain("finish");
    r.setPhase("finish");
    expect(r.kinds().at(-1)).toBe("finish");
  });

  it("the finish carries what the black squares on the screen play, whatever the letters", () => {
    const notes = (value: string) => {
      const r = room();
      for (const c of OPEN) r.set(c, value, "ada");
      r.setPhase("finish");
      return r.heard.at(-1)?.m;
    };
    expect(notes("A")).toEqual({ k: "finish", notes: readNotes(puzzle) });
    expect(notes("Z")).toEqual(notes("A"));
  });
});

describe("the room's quiet", () => {
  const finish = { k: "finish", notes: readNotes(puzzle) };
  it("a stall and the letter that ends it make no sound; the finish does", () => {
    expect(phaseMoment("solving", "stall", puzzle)).toBeNull();
    expect(phaseMoment("vote", "stall", puzzle)).toBeNull();
    expect(phaseMoment("stall", "solving", puzzle)).toBeNull();
    expect(phaseMoment("stall", "vote", puzzle)).toBeNull();
    expect(phaseMoment("stall", "finish", puzzle)).toEqual(finish);
    expect(phaseMoment("solving", "finish", puzzle)).toEqual(finish);
  });

  it("a room that stalls and wakes again hears only its letters", () => {
    const r = room();
    r.set(OPEN[0]!, "A", "ada");
    r.setPhase("stall");
    r.set(OPEN[1]!, "B", "bo");
    r.setPhase("solving");
    expect(r.kinds()).toEqual(["key", "key"]);
  });

  it("other turns of phase make no sound of their own", () => {
    for (const [a, b] of [
      ["lobby", "solving"],
      ["solving", "vote"],
      ["vote", "solving"],
      ["finish", "rest"],
      ["stall", "stall"],
      ["stall", "finish"],
    ] as const)
      expect(phaseMoment(a, b, puzzle), `${a} to ${b}`).toEqual(
        b === "finish" ? finish : null,
      );
  });
});

describe("people", () => {
  it("an arrival sounds with the arrival's place in the room; the mark's blink comes with it", () => {
    const r = room();
    r.at(1_000);
    r.join("cy");
    expect(r.heard.map((h) => h.m)).toEqual([
      { k: "arrive", order: 2, blink: true },
    ]);
  });

  it("not the TV itself, not a spectator, not a friend's quick reconnect", () => {
    const r = room();
    r.at(1_000);
    r.join("tv");
    r.join("ghost", "spectator");
    r.drop("ada");
    r.clear();
    r.at(20_000);
    r.join("ada");
    expect(r.heard).toEqual([]);
  });

  it("a leave lifts a tile for someone the strip showed", () => {
    const r = room();
    r.drop("bo");
    expect(r.heard.map((h) => h.m)).toEqual([{ k: "leave", order: 1 }]);
  });

  it("joins close together each sound, but only the first blinks, as the mark does", () => {
    const r = room();
    r.at(1_000);
    r.join("cy");
    r.at(2_000);
    r.join("dee");
    expect(r.heard.map((h) => h.m)).toEqual([
      { k: "arrive", order: 2, blink: true },
      { k: "arrive", order: 3, blink: false },
    ]);
  });

  it("no blink where the screen shows none: the lobby's and the finish's Crosstopher, Reduce Motion", () => {
    for (const [phase, reduced] of [
      ["lobby", false],
      ["finish", false],
      ["solving", true],
    ] as const) {
      const r = room();
      r.setPhase(phase);
      r.setReduced(reduced);
      r.clear();
      r.at(5_000);
      r.join("cy");
      expect(r.heard.map((h) => h.m)).toEqual([
        { k: "arrive", order: 2, blink: false },
      ]);
    }
  });

  it("the ninth person and on sit at the end of the room", () => {
    const r = room();
    ["c", "d", "e", "f", "g", "h", "i", "j"].forEach((u, i) => {
      r.at(10_000 * (i + 1));
      r.join(u);
    });
    const orders = r.heard.map((h) => h.m.k === "arrive" && h.m.order);
    expect(orders).toEqual([2, 3, 4, 5, 6, 7, 7, 7]);
  });
});

describe("the vote", () => {
  it("opening calls the room, each ballot is set down, a pass steps home and the marks knock in order", () => {
    const r = room({
      participants: [
        person("tv", "host"),
        person("ada"),
        person("bo"),
        person("cy"),
      ],
    });
    const v = r.open("ada");
    r.cast(v, "bo", true);
    r.cast(v, "cy", false);
    const wrong = [OPEN[3]!, OPEN[0]!];
    r.close(v, "passed", wrong);
    expect(r.heard).toEqual([
      { m: { k: "voteOpen" }, delay: 0 },
      { m: { k: "ballot", n: 2 }, delay: 0 },
      { m: { k: "ballot", n: 3 }, delay: 0 },
      { m: { k: "votePass" }, delay: 0 },
      { m: { k: "mark", x: across(OPEN[0]!, puzzle.cols), n: 0 }, delay: 0.16 },
      { m: { k: "mark", x: across(OPEN[3]!, puzzle.cols), n: 1 }, delay: 0.26 },
    ]);
  });

  it("a failed vote leaves quietly: the prototype gives it no sound", () => {
    const r = room();
    const v = r.open("ada");
    r.clear();
    r.close(v, "failed");
    expect(r.heard).toEqual([]);
  });

  it(`a check that marks many squares knocks at most ${MAX_MARKS} times`, () => {
    const r = room();
    const v = r.open("ada");
    r.clear();
    r.close(v, "passed", OPEN.slice(0, 20));
    expect(r.kinds().filter((k) => k === "mark")).toHaveLength(MAX_MARKS);
  });

  it("a TV that opens on a vote already running does not call it again", () => {
    const r = room({
      checkVote: {
        openedSeq: 1,
        by: "ada",
        electorate: ["ada", "bo"],
        approvals: ["ada"],
        rejections: [],
        needed: 2,
        expiresAt: "2026-12-15T20:01:00Z",
      },
    });
    expect(r.heard).toEqual([]);
  });

  it("stop ends the watch: nothing after it is heard", () => {
    const r = room();
    r.watch.stop();
    r.set(OPEN[0]!, "A", "ada");
    r.join("cy");
    r.open("ada");
    expect(r.heard).toEqual([]);
  });
});
