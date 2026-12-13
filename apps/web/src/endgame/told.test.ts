// The rows as iOS tells them (ENDGAME-SURFACE.md 2.1): the opening in two rows, and the finish
// taking in the words it reports. Read from typed values the wire sent, never a pick's kind.
import { describe, expect, it } from "vitest";
import { buildPlayLog } from "./playLog";
import type { GridWord } from "./logRows";
import type { Keystroke, WirePick } from "./wire";
import { splitOpening, toldRows } from "./told";
import type { OpeningRule } from "./told";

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
  it("the opening splits at a later sentence carrying a time and a clue", () => {
    const out = splitOpening([opening], words);
    expect(out).toHaveLength(2);
    expect(out[0]!.sentences).toHaveLength(1);
    expect(out[1]).toMatchObject({ atSeconds: 10, cells: [0, 1] });
  });

  it("the finish takes in the word rows its sentences name, finished at its moment", () => {
    const log = buildPlayLog(keystrokes);
    const rows = toldRows(
      log,
      keystrokes.rows,
      [opening, finish],
      words,
      () => "Ana",
      splitOpening,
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

  it("tells the opening by the rule it is given: kept whole, it is one row", () => {
    const log = buildPlayLog(keystrokes);
    const told = (rule: OpeningRule) =>
      toldRows(
        log,
        keystrokes.rows,
        [opening, finish],
        words,
        () => "Ana",
        rule,
      ).filter((r) => r.kind === "pick").length;
    expect(told(splitOpening)).toBe(3);
    expect(told((picks) => [...picks])).toBe(2);
  });
});
