// The rows as told (ENDGAME-SURFACE.md 2.1): every pick one row as the wire sent it, the opening
// included, and the finish taking in the words it reports. Read from typed values the wire sent,
// never a pick's kind.
import { describe, expect, it } from "vitest";
import { buildPlayLog } from "./playLog";
import type { GridWord } from "./logRows";
import type { Keystroke, WirePick } from "./wire";
import { rowKeys } from "./logRows";
import { sharedRows, toldIndex, toldRows } from "./told";

const words: GridWord[] = [
  { number: 1, direction: "across", cells: [0, 1] },
  { number: 3, direction: "across", cells: [2, 3] },
  { number: 1, direction: "down", cells: [0, 2] },
  { number: 2, direction: "down", cells: [1, 3] },
];
const ev = (cell: number, at: number): Keystroke => ({
  cell,
  userId: "a",
  value: "A",
  atSeconds: at,
  correct: true,
  first: true,
});
const keystrokes = {
  durationSeconds: 40,
  events: [ev(0, 0), ev(1, 10), ev(2, 20), ev(3, 40)],
  rows: [
    { event: 1, clues: [{ number: 1, direction: "across" as const }] },
    { event: 2, clues: [{ number: 1, direction: "down" as const }] },
    {
      event: 3,
      clues: [
        { number: 3, direction: "across" as const },
        { number: 2, direction: "down" as const },
      ],
    },
  ],
};
const opening: WirePick = {
  slot: "opening",
  kind: "opening",
  atSeconds: 0,
  playFromSeconds: 0,
  cells: [0],
  sentences: [
    {
      key: "opening.square",
      args: {
        user: { user: "a" },
        clue: { clue: { number: 1, direction: "across" } },
      },
    },
    {
      key: "opening.word",
      args: {
        clue: { clue: { number: 1, direction: "across" } },
        time: { time: 10 },
      },
    },
  ],
};
const finish: WirePick = {
  slot: "finish",
  kind: "finish",
  atSeconds: 40,
  playFromSeconds: 30,
  cells: [3],
  sentences: [
    {
      key: "finish.one",
      args: {
        user: { user: "a" },
        time: { time: 40 },
        clue: { clue: { number: 3, direction: "across" } },
      },
    },
  ],
};

describe("the rows as told (ENDGAME-SURFACE.md 2.1)", () => {
  it("the opening is one row, as sent, lighting its own square: no first-word row of its own", () => {
    const log = buildPlayLog(keystrokes);
    const rows = toldRows(log, keystrokes.rows, [opening], words, () => "Ana");
    const picks = rows.filter((r) => r.kind === "pick");
    expect(picks).toHaveLength(1);
    const first = picks[0]!;
    if (first.kind !== "pick") throw new Error("expected a pick row");
    expect(first.pick.pick.cells).toEqual([0]);
    expect(first.pick.pick.atSeconds).toBe(0);
  });

  it("the finish takes in the word rows its sentences name, finished at its moment", () => {
    const log = buildPlayLog(keystrokes);
    const rows = toldRows(
      log,
      keystrokes.rows,
      [opening, finish],
      words,
      () => "Ana",
    );
    const kinds = rows.map((r) => r.kind);
    expect(kinds[kinds.length - 1]).toBe("end");
    const last = rows[rows.length - 2]!;
    expect(last.kind).toBe("pick");
    // 3 Across went into the finish; 2 Down, which it does not name, keeps its row.
    const wordRows = rows.filter((r) => r.kind === "word");
    expect(
      wordRows.flatMap((r) =>
        r.kind === "word"
          ? r.words.map((w) => w.clue.number + w.clue.direction)
          : [],
      ),
    ).toEqual(["1across", "1down", "2down"]);
    if (last.kind === "pick")
      expect([...last.pick.pick.cells].sort()).toEqual([2, 3]);
  });

  it("tells one row a pick: the opening and the finish make two", () => {
    const log = buildPlayLog(keystrokes);
    const rows = toldRows(
      log,
      keystrokes.rows,
      [opening, finish],
      words,
      () => "Ana",
    );
    expect(rows.filter((r) => r.kind === "pick")).toHaveLength(2);
  });
});

const finishTwo: WirePick = {
  ...finish,
  sentences: [
    {
      key: "finish.two",
      args: {
        user: { user: "a" },
        time: { time: 40 },
        first: { clue: { number: 3, direction: "across" } },
        second: { clue: { number: 2, direction: "down" } },
      },
    },
  ],
};
const aside: WirePick = {
  slot: "aside",
  kind: "cameo",
  atSeconds: 15,
  playFromSeconds: 12,
  cells: [1],
  sentences: [{ key: "cameo.lookedOn", args: { user: { user: "a" } } }],
};
const keysOf = (rows: Parameters<typeof rowKeys>[0]) => rowKeys(rows).rows;

describe("every pick keeps a row in the play (log-rows.json)", () => {
  it("a pick this build cannot say is a row, unsaid, lighting its own squares", () => {
    const log = buildPlayLog(keystrokes);
    const rows = toldRows(
      log,
      keystrokes.rows,
      [opening, aside, finish],
      words,
      () => "Ana",
    );
    expect(keysOf(rows)).toEqual([
      "p:opening:0",
      "w:1",
      "p:aside:15000",
      "w:2",
      "w:3",
      "p:finish:40000",
      "e:40000",
    ]);
    const row = rows[2]!;
    if (row.kind !== "pick") throw new Error("expected a pick row");
    expect(row.pick.text).toBe("");
    expect(row.pick.pick.cells).toEqual([1]);
  });

  it("an unsaid finish names no word, so it takes in none", () => {
    const log = buildPlayLog(keystrokes);
    const mute = { ...finishTwo, sentences: [] };
    const rows = toldRows(
      log,
      keystrokes.rows,
      [opening, mute],
      words,
      () => "Ana",
    );
    expect(keysOf(rows)).toEqual(
      keysOf(
        sharedRows(log, keystrokes.rows, [opening, mute], words, () => "Ana"),
      ),
    );
  });
});

describe("toldIndex: the rows as told against the shared index", () => {
  it("a word row the finish took in whole shows as the finish's row; every other row is itself", () => {
    const log = buildPlayLog(keystrokes);
    const picks = [opening, aside, finishTwo];
    const shared = sharedRows(log, keystrokes.rows, picks, words, () => "Ana");
    const told = toldRows(log, keystrokes.rows, picks, words, () => "Ana");
    expect(keysOf(shared)).toEqual([
      "p:opening:0",
      "w:1",
      "p:aside:15000",
      "w:2",
      "w:3",
      "p:finish:40000",
      "e:40000",
    ]);
    expect(keysOf(told)).toEqual([
      "p:opening:0",
      "w:1",
      "p:aside:15000",
      "w:2",
      "p:finish:40000",
      "e:40000",
    ]);
    const { toShared, toTold } = toldIndex(told, shared);
    expect(toShared).toEqual([0, 1, 2, 3, 5, 6]);
    // w:3 went into the finish: its shared index shows the finish's row.
    expect(toTold).toEqual([0, 1, 2, 3, 4, 4, 5]);
  });

  it("a word row the finish took in part keeps its row, and the mapping is the identity", () => {
    const log = buildPlayLog(keystrokes);
    const picks = [opening, finish];
    const shared = sharedRows(log, keystrokes.rows, picks, words, () => "Ana");
    const told = toldRows(log, keystrokes.rows, picks, words, () => "Ana");
    expect(keysOf(told)).toEqual(keysOf(shared));
    const same = shared.map((_, i) => i);
    expect(toldIndex(told, shared)).toEqual({ toShared: same, toTold: same });
  });

  it("the fingerprint is the shared rows', whatever the fold drew", () => {
    const log = buildPlayLog(keystrokes);
    const picks = [opening, aside, finishTwo];
    const shared = rowKeys(
      sharedRows(log, keystrokes.rows, picks, words, () => "Ana"),
    );
    expect(shared.fingerprint).toMatch(/^7-[0-9a-f]{8}$/);
    // A build that can say none of them builds the same rows, so the same fingerprint.
    const mute = picks.map((p) => ({ ...p, sentences: [] }));
    expect(
      rowKeys(sharedRows(log, keystrokes.rows, mute, words, () => "Ana")),
    ).toEqual(shared);
  });
});
