// The log's rows and the play log under them (ENDGAME-SURFACE.md sections 1 and 2.1). The
// device derives no row: it sorts what the two routes sent and reads letters off the log.
import { describe, expect, it } from "vitest";
import {
  indexWords,
  logRows,
  pickRowSeconds,
  picksOfWord,
  wordsInOrder,
} from "./logRows";
import type { GridWord } from "./logRows";
import { buildPlayLog } from "./playLog";
import { renderPick } from "./sentences";
import type { RenderedPick } from "./sentences";
import type { Keystroke, KeystrokesResponse, WirePick } from "./wire";

// A 2 by 2 grid: 1 Across [0, 1], 3 Across [2, 3], 1 Down [0, 2], 2 Down [1, 3].
const ACROSS: GridWord[] = [
  { number: 1, direction: "across", cells: [0, 1] },
  { number: 3, direction: "across", cells: [2, 3] },
];
const DOWN: GridWord[] = [
  { number: 1, direction: "down", cells: [0, 2] },
  { number: 2, direction: "down", cells: [1, 3] },
];
const WORDS = indexWords(ACROSS, DOWN);

const key = (
  cell: number,
  userId: string,
  value: string | null,
  atSeconds: number,
  correct: boolean,
  first: boolean,
): Keystroke => ({ cell, userId, value, atSeconds, correct, first });

// u2 types a wrong letter first; u1 places square 0; u2 fixes square 1, finishing 1 Across;
// u2 writes over u1's square 0 and u1 restores it; then squares 2 and 3 go in.
const LOG: KeystrokesResponse = {
  durationSeconds: 20,
  events: [
    key(1, "u2", "X", 0, false, false),
    key(0, "u1", "A", 6.4, true, true),
    key(1, "u2", "B", 8, true, true),
    key(0, "u2", "Q", 9, false, false),
    key(0, "u1", null, 10, false, false),
    key(0, "u2", "a", 11, true, false),
    key(2, "u1", "C", 12, true, true),
    key(3, "u1", "D", 20, true, true),
  ],
  rows: [
    { event: 2, clues: [{ number: 1, direction: "across" }] },
    { event: 6, clues: [{ number: 1, direction: "down" }] },
    {
      event: 7,
      clues: [
        { number: 3, direction: "across" },
        { number: 2, direction: "down" },
      ],
    },
  ],
};

const names = (id: string): string | null =>
  ({ u1: "Ada", u2: "Bo" })[id] ?? null;

function rendered(wire: WirePick): RenderedPick {
  const r = renderPick(wire, names);
  if (r === null) throw new Error("fixture pick does not render");
  return r;
}

const OPENING = rendered({
  slot: "opening",
  kind: "first-square",
  atSeconds: 6.4,
  playFromSeconds: 3.9,
  cells: [0],
  sentences: [
    {
      key: "opening.square",
      args: {
        user: { user: "u1" },
        clue: { clue: { number: 1, direction: "across" } },
      },
    },
  ],
});
const FINISH = rendered({
  slot: "finish",
  kind: "last-square",
  atSeconds: 20,
  playFromSeconds: 17.5,
  cells: [3],
  sentences: [
    {
      key: "finish.two",
      args: {
        user: { user: "u1" },
        time: { time: 20 },
        first: { clue: { number: 3, direction: "across" } },
        second: { clue: { number: 2, direction: "down" } },
      },
    },
  ],
});
/** A pick at the very instant a word was finished. */
const AT_EIGHT = rendered({
  slot: "stall",
  kind: "silence",
  atSeconds: 8,
  playFromSeconds: 8,
  cells: [1],
  sentences: [{ key: "silence.gap", args: { span: { duration: 60 } } }],
});

describe("the play log", () => {
  const log = buildPlayLog(LOG);

  it("a position is keystrokes landed, and the solve clock maps to it and back", () => {
    expect(log.count).toBe(8);
    expect(log.indexAt(0)).toBe(0);
    expect(log.indexAt(2.999)).toBe(2);
    expect(log.indexAt(3)).toBe(3);
    expect(log.indexAt(99)).toBe(8);
    // Keystroke i lands at position i + 1.
    expect(log.toPosition(6.4)).toBe(2);
    expect(log.toPosition(8)).toBe(3);
    expect(log.toPosition(7.2)).toBeCloseTo(2.5, 9);
    expect(log.toSeconds(2.5)).toBeCloseTo(7.2, 9);
    expect(log.toSeconds(8)).toBe(20);
    expect(log.landedBy(8)).toBe(3);
    expect(log.landedBy(7.99)).toBe(2);
    // Strictly before a moment: the keystroke at that very instant is not counted.
    expect(log.landedBefore(8)).toBe(2);
    expect(log.landedBefore(8.01)).toBe(3);
    expect(log.landedBefore(0)).toBe(0);
  });

  it("the standing letter is a square's latest keystroke, unless that was an erasure", () => {
    expect(log.standing(1, 0)).toBeNull();
    expect(log.standing(1, 1)?.value).toBe("X");
    expect(log.standing(1, 3)?.value).toBe("B");
    expect(log.standing(0, 4)?.value).toBe("Q");
    expect(log.standing(0, 5)).toBeNull();
    expect(log.standing(0, 6)?.value).toBe("a");
  });

  it("a square's owner is the author of its first correct entry, whoever typed the standing letter", () => {
    expect(log.ownerOf(0)).toBe("u1");
    expect(log.standing(0, 8)?.userId).toBe("u2");
    expect(log.ownerOf(1)).toBe("u2");
    expect(log.ownerOf(9)).toBeNull();
  });

  it("counts squares in place at every position", () => {
    expect([...log.placed]).toEqual([0, 0, 1, 2, 1, 1, 2, 3, 4]);
  });

  it("a scrub touches the squares between two positions, in either direction", () => {
    expect([...log.touched(3, 6)]).toEqual([0]);
    expect([...log.touched(6, 3)]).toEqual([0]);
    expect([...log.touched(0, 8)].sort()).toEqual([0, 1, 2, 3]);
  });
});

describe("the log's rows", () => {
  const log = buildPlayLog(LOG);

  it("one word row per finished entry, one per pick, one end row, in time order", () => {
    const rows = logRows(log, LOG.rows, [OPENING, FINISH], WORDS);
    expect(rows.map((r) => [r.kind, r.t])).toEqual([
      ["pick", 6.4],
      ["word", 8],
      ["word", 12],
      ["word", 20],
      ["pick", 20],
      ["end", 20],
    ]);
  });

  it("at one instant a word row comes before a pick row, and picks keep the order sent", () => {
    const rows = logRows(log, LOG.rows, [OPENING, AT_EIGHT, FINISH], WORDS);
    expect(rows.slice(1, 3).map((r) => r.kind)).toEqual(["word", "pick"]);
    const twins = logRows(log, LOG.rows, [FINISH, { ...FINISH }], WORDS);
    const picks = twins.filter((r) => r.kind === "pick");
    expect(picks[0]?.kind === "pick" && picks[0].pick).toBe(FINISH);
  });

  it("a pick's row sits where pickRowSeconds puts it: today, at its moment", () => {
    expect(pickRowSeconds(OPENING.pick)).toBe(6.4);
    expect(pickRowSeconds(FINISH.pick)).toBe(20);
    const rows = logRows(log, LOG.rows, [OPENING, FINISH], WORDS);
    for (const row of rows)
      if (row.kind === "pick") expect(row.t).toBe(row.pick.pick.atSeconds);
  });

  it("the placement is the one thing that sorts a pick: another function, another place", () => {
    // The finish's lead-in starts at 17.5, before the word finished at 20. Placed there, its
    // row comes before that word's row; placed at its moment, after it.
    const at = logRows(log, LOG.rows, [OPENING, FINISH], WORDS);
    const lead = logRows(
      log,
      LOG.rows,
      [OPENING, FINISH],
      WORDS,
      (pick) => pick.playFromSeconds,
    );
    expect(at.map((r) => r.kind)).toEqual([
      "pick",
      "word",
      "word",
      "word",
      "pick",
      "end",
    ]);
    expect(lead.map((r) => [r.kind, r.t])).toEqual([
      ["pick", 3.9],
      ["word", 8],
      ["word", 12],
      ["pick", 17.5],
      ["word", 20],
      ["end", 20],
    ]);
    // The pick itself is untouched: its moment is still its own.
    const moved = lead[3];
    expect(moved?.kind === "pick" && moved.pick.pick.atSeconds).toBe(20);
  });

  it("a word row names nobody: its letters as they stood when it was finished, tinted by owner", () => {
    const rows = logRows(log, LOG.rows, [], WORDS);
    const first = rows[0];
    expect(first?.kind).toBe("word");
    if (first?.kind !== "word") return;
    expect(first.words).toEqual([
      {
        clue: { number: 1, direction: "across" },
        cells: [0, 1],
        chips: [
          { letter: "A", owner: "u1" },
          { letter: "B", owner: "u2" },
        ],
      },
    ]);
    // 1 Down was finished after square 0 was written over and restored by someone else: the
    // letter is the one standing then, the tint is still the person who placed the square.
    const second = rows[1];
    expect(second?.kind === "word" && second.words[0]?.chips).toEqual([
      { letter: "a", owner: "u1" },
      { letter: "C", owner: "u1" },
    ]);
  });

  it("two words finished on one keystroke share a row, across first as sent", () => {
    const rows = logRows(log, LOG.rows, [], WORDS);
    const last = rows[2];
    expect(
      last?.kind === "word" && last.words.map((w) => w.clue.direction),
    ).toEqual(["across", "down"]);
  });

  it("the words open in the order the log meets them", () => {
    const rows = logRows(log, LOG.rows, [OPENING, FINISH], WORDS);
    expect(
      wordsInOrder(rows).map((w) => `${w.clue.number}${w.clue.direction}`),
    ).toEqual(["1across", "1down", "3across", "2down"]);
  });
});

describe("a word's picks", () => {
  it("are those that name it in a sentence, or whose one or two squares start in it", () => {
    const picks = [OPENING, AT_EIGHT, FINISH];
    const of = (number: number, direction: "across" | "down") =>
      picksOfWord(picks, {
        clue: { number, direction },
        cells: WORDS.get(`${number}-${direction}`)?.cells ?? [],
      });
    // 1 Across: named by the opening, and square 1 of the silence is in it.
    expect(of(1, "across")).toEqual([OPENING, AT_EIGHT]);
    // 1 Down: the opening's square 0 is in it, though no sentence names it.
    expect(of(1, "down")).toEqual([OPENING]);
    // 2 Down: named by the finish; the silence's square 1 is in it.
    expect(of(2, "down")).toEqual([AT_EIGHT, FINISH]);
  });

  it("a pick of many squares belongs only to the words its sentences name", () => {
    const run = rendered({
      slot: "run",
      kind: "run",
      atSeconds: 12,
      playFromSeconds: 11,
      cells: [0, 1, 2],
      sentences: [
        {
          key: "run.placed",
          args: {
            user: { user: "u1" },
            count: { count: 3 },
            span: { duration: 6 },
          },
        },
      ],
    });
    expect(
      picksOfWord([run], {
        clue: { number: 1, direction: "across" },
        cells: [0, 1],
      }),
    ).toEqual([]);
  });
});
