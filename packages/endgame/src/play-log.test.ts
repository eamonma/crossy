/**
 * Runs playLog against vectors/endgame/play-log.json, the golden written before this
 * package (CLAUDE.md house rule; design/post-game/ENDGAME.md section 8), then covers what
 * the vectors do not reach: the INV-6 shape of the output, purity, defensive ordering,
 * and agreement with the engine and with a brute-force replay.
 *
 * A narrow per-file reader, as packages/engine/src/analysis.test.ts is for
 * vectors/analysis: it reads the one file, runs playLog on each case's `given`, and
 * deep-equals the whole result against the case's `then`.
 *
 * Test files are exempt from the endgame-is-pure rule (.dependency-cruiser.cjs), so
 * node:fs and node:path are allowed here; the package's source imports only the engine.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  collapseIdle,
  matches,
  SITTING_GAP_MS,
  solveTrace,
} from "@crossy/engine";
import type { Solution, SolveEvent } from "@crossy/engine";
import { playLog } from "./index";
import type { ClueRef, PlayLog, PlayLogRow, Word } from "./index";

const here = dirname(fileURLToPath(import.meta.url));
const vectorPath = resolve(here, "../../../vectors/endgame/play-log.json");

interface PlayLogCase {
  readonly name: string;
  readonly intent: string;
  readonly given: {
    readonly solution: [number, string][];
    readonly words: Word[];
    readonly events: SolveEvent[];
  };
  readonly then: PlayLog;
}

const cases = JSON.parse(readFileSync(vectorPath, "utf8")) as PlayLogCase[];

describe("vectors/endgame/play-log.json", () => {
  it("holds cases, each named once, with events in seq order", () => {
    expect(cases.length).toBeGreaterThan(0);
    expect(new Set(cases.map((c) => c.name)).size).toBe(cases.length);
    for (const c of cases) {
      const seqs = c.given.events.map((e) => e.seq);
      expect(seqs).toEqual([...seqs].sort((a, b) => a - b));
    }
  });

  for (const c of cases) {
    it(c.name, () => {
      const log = playLog(
        c.given.events,
        new Map(c.given.solution),
        c.given.words,
      );
      expect(log).toStrictEqual(c.then);
    });
  }
});

// A 3 by 3 grid with no blocks: three across words and three down words.
//   0 1 2
//   3 4 5
//   6 7 8
const GRID_WORDS: Word[] = [
  { number: 1, direction: "across", cells: [0, 1, 2] },
  { number: 4, direction: "across", cells: [3, 4, 5] },
  { number: 5, direction: "across", cells: [6, 7, 8] },
  { number: 1, direction: "down", cells: [0, 3, 6] },
  { number: 2, direction: "down", cells: [1, 4, 7] },
  { number: 3, direction: "down", cells: [2, 5, 8] },
];
const GRID_SOLUTION: Solution = new Map(
  ["A", "B", "C", "D", "E", "F", "G", "H", "I"].map((v, cell) => [cell, v]),
);

function ev(
  seq: number,
  cell: number,
  userId: string,
  value: string | null,
  at: number,
): SolveEvent {
  return { seq, cell, userId, value, at };
}

/** Every string anywhere in a value, however deep. */
function stringsIn(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(stringsIn);
  if (value !== null && typeof value === "object") {
    return Object.values(value).flatMap(stringsIn);
  }
  return [];
}

describe("playLog and INV-6", () => {
  // Square 0 is a rebus placed by its first character (nobody types the whole answer), square 1 only ever holds a wrong
  // letter, square 2 is placed. So STAR and Q are solution values that nobody typed.
  const solution: Solution = new Map([
    [0, "STAR"],
    [1, "Q"],
    [2, "Z"],
  ]);
  const words: Word[] = [{ number: 1, direction: "across", cells: [0, 1, 2] }];
  const events = [
    ev(1, 0, "ada", "S", 0),
    ev(2, 1, "bo", "X", 1000),
    ev(3, 2, "ada", "Z", 2000),
    ev(4, 1, "bo", null, 3000),
  ];

  it("INV-6: every string in the output is a typed value, a user id or a direction", () => {
    const log = playLog(events, solution, words);
    expect(log.events).toHaveLength(events.length);
    const allowed = new Set<string>(["across", "down"]);
    for (const e of events) {
      allowed.add(e.userId);
      if (e.value !== null) allowed.add(e.value);
    }
    for (const s of stringsIn(log)) expect(allowed.has(s)).toBe(true);
  });

  it("INV-6: a solution value nobody typed is nowhere in the serialized output", () => {
    const wire = JSON.stringify(playLog(events, solution, words));
    expect(wire).not.toContain("STAR");
    expect(wire).not.toContain("Q");
    // The solution still decided the booleans: the first character placed the rebus.
    expect(wire).toContain('"value":"S"');
  });

  it("INV-6: an event has exactly the six wire fields, a row two and a clue two", () => {
    const full = playLog(
      [ev(1, 0, "ada", "A", 0), ev(2, 1, "bo", "B", 1000)],
      new Map([
        [0, "A"],
        [1, "B"],
      ]),
      [{ number: 1, direction: "across", cells: [0, 1] }],
    );
    expect(Object.keys(full).sort()).toEqual([
      "durationSeconds",
      "events",
      "rows",
    ]);
    for (const e of full.events) {
      expect(Object.keys(e).sort()).toEqual([
        "atSeconds",
        "cell",
        "correct",
        "first",
        "userId",
        "value",
      ]);
    }
    expect(full.rows).toHaveLength(1);
    for (const row of full.rows) {
      expect(Object.keys(row).sort()).toEqual(["clues", "event"]);
      for (const clue of row.clues) {
        expect(Object.keys(clue).sort()).toEqual(["direction", "number"]);
      }
    }
  });
});

describe("playLog and INV-9", () => {
  const events = [
    ev(1, 0, "ada", "A", 5000),
    ev(2, 1, "bo", "X", 6000),
    ev(3, 1, "bo", "B", 7000 + SITTING_GAP_MS),
    ev(4, 2, "ada", "C", 9000 + SITTING_GAP_MS),
  ];

  it("INV-9: frozen inputs are read, never written, and left as they were", () => {
    const frozenEvents = Object.freeze(events.map((e) => Object.freeze(e)));
    const frozenWords = Object.freeze(
      GRID_WORDS.map((w) =>
        Object.freeze({ ...w, cells: Object.freeze([...w.cells]) }),
      ),
    );
    const before = JSON.stringify([frozenEvents, frozenWords]);
    const log = playLog(frozenEvents, GRID_SOLUTION, frozenWords);
    expect(log.events).toHaveLength(events.length);
    expect(JSON.stringify([frozenEvents, frozenWords])).toBe(before);
  });

  it("INV-9: no clock, no randomness: the same inputs give the same log twice", () => {
    const once = playLog(events, GRID_SOLUTION, GRID_WORDS);
    expect(once.events).toHaveLength(events.length);
    expect(playLog(events, GRID_SOLUTION, GRID_WORDS)).toStrictEqual(once);
  });
});

describe("playLog composes the engine", () => {
  // Three sittings: a wrong letter alone, then two keystrokes, then three. Both gaps are
  // seams; the second is far over the threshold.
  const events = [
    ev(3, 4, "ada", "Z", 10_000),
    ev(5, 4, "ada", "E", 10_000 + SITTING_GAP_MS),
    ev(6, 0, "bo", "A", 12_500 + SITTING_GAP_MS),
    ev(9, 0, "cy", "A", 12_500 + 5 * SITTING_GAP_MS),
    ev(10, 0, "cy", null, 13_000 + 5 * SITTING_GAP_MS),
    ev(14, 8, "bo", "I", 13_250 + 5 * SITTING_GAP_MS),
  ];

  it("D29: the clock is collapseIdle's active axis, zeroed on the first keystroke", () => {
    const active = collapseIdle(events);
    const zero = active[0]?.at ?? Number.NaN;
    const log = playLog(events, GRID_SOLUTION, GRID_WORDS);
    expect(log.events.map((e) => e.atSeconds)).toEqual(
      active.map((e) => (e.at - zero) / 1000),
    );
    expect(log.events.map((e) => e.atSeconds)).toEqual([
      0, 0, 2.5, 2.5, 3, 3.25,
    ]);
    expect(log.durationSeconds).toBe(3.25);
  });

  it("FIRST-CORRECT: first marks exactly the solve trace's entries, one per square", () => {
    const trace = solveTrace(collapseIdle(events), GRID_SOLUTION);
    const log = playLog(events, GRID_SOLUTION, GRID_WORDS);
    const firsts = log.events.flatMap((e, i) => (e.first ? [i] : []));
    // seq 5 (index 1), seq 6 (index 2) and seq 14 (index 5); cy's A at seq 9 is correct
    // and not first.
    expect(firsts).toEqual([1, 2, 5]);
    expect(firsts.map((i) => log.events[i]?.cell)).toEqual(
      trace.map((t) => t.cell),
    );
    expect(firsts.map((i) => log.events[i]?.userId)).toEqual(
      trace.map((t) => t.userId),
    );
    expect(log.events[3]).toMatchObject({ correct: true, first: false });
  });

  it("keystrokes given out of seq order are numbered in seq order", () => {
    const shuffled = [4, 0, 5, 2, 1, 3]
      .map((i) => events[i])
      .filter((e): e is SolveEvent => e !== undefined);
    expect(shuffled).toHaveLength(events.length);
    const log = playLog(shuffled, GRID_SOLUTION, GRID_WORDS);
    expect(log).toStrictEqual(playLog(events, GRID_SOLUTION, GRID_WORDS));
    expect(log.events.map((e) => e.value)).toEqual(events.map((e) => e.value));
  });

  it("a square with no solution entry is never correct, and its word is never finished", () => {
    const solution: Solution = new Map([[0, "A"]]);
    const words: Word[] = [{ number: 1, direction: "across", cells: [0, 1] }];
    const log = playLog(
      [ev(1, 0, "ada", "A", 0), ev(2, 1, "ada", "B", 1000)],
      solution,
      words,
    );
    expect(log.events[1]).toMatchObject({ correct: false, first: false });
    expect(log.rows).toEqual([]);
  });

  it("a word with no squares is never finished", () => {
    const log = playLog([ev(1, 0, "ada", "A", 0)], GRID_SOLUTION, [
      { number: 9, direction: "across", cells: [] },
    ]);
    expect(log.events).toHaveLength(1);
    expect(log.rows).toEqual([]);
  });
});

/**
 * The definition of ENDGAME.md section 4, written the slow way: replay the board from
 * nothing for every keystroke and every word. A word's row is at the first index where
 * each of its squares has a correct standing letter.
 */
function rowsByReplay(
  ordered: readonly SolveEvent[],
  solution: Solution,
  words: readonly Word[],
): PlayLogRow[] {
  const standsCorrect = (cell: number, upTo: number): boolean => {
    for (let i = upTo; i >= 0; i--) {
      const e = ordered[i];
      if (e === undefined || e.cell !== cell) continue;
      const expected = solution.get(cell);
      return (
        e.value !== null && expected !== undefined && matches(expected, e.value)
      );
    }
    return false;
  };
  const byEvent = new Map<number, ClueRef[]>();
  const acrossFirst = [...words].sort(
    (a, b) =>
      Number(a.direction === "down") - Number(b.direction === "down") ||
      a.number - b.number,
  );
  for (const word of acrossFirst) {
    for (let i = 0; i < ordered.length; i++) {
      if (word.cells.every((cell) => standsCorrect(cell, i))) {
        const clues = byEvent.get(i) ?? [];
        clues.push({ number: word.number, direction: word.direction });
        byEvent.set(i, clues);
        break;
      }
    }
  }
  return [...byEvent.entries()]
    .sort(([a], [b]) => a - b)
    .map(([event, clues]) => ({ event, clues }));
}

/** A seeded generator, so the logs below are the same on every run (no ambient randomness). */
function lcg(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

describe("playLog's clock under skew", () => {
  it("the clock never steps back: the running maximum of the engine's axis, over 200 seeded logs", () => {
    let stepsBack = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const next = lcg(seed);
      const events: SolveEvent[] = [];
      let at = 1_000_000;
      for (let i = 0; i < 40; i++) {
        const roll = next();
        // Mostly forward. Sometimes backward (skew), sometimes the same instant,
        // sometimes across a sitting seam.
        if (roll < 0.15) at -= Math.floor(next() * 5000);
        else if (roll < 0.25) at += 0;
        else if (roll < 0.3) at += SITTING_GAP_MS + Math.floor(next() * 5000);
        else at += Math.floor(next() * 5000);
        events.push(ev(i + 1, Math.floor(next() * 9), "ada", "A", at));
      }

      // The engine's axis, untouched, and the wire's rule on top of it.
      const active = collapseIdle(events);
      const zero = active[0]?.at ?? Number.NaN;
      stepsBack += active.filter(
        (e, i) => i > 0 && e.at < (active[i - 1]?.at ?? Number.NaN),
      ).length;
      let latest = 0;
      const expected = active.map((e) => {
        latest = Math.max(latest, e.at - zero);
        return latest / 1000;
      });

      const log = playLog(events, GRID_SOLUTION, GRID_WORDS);
      const times = log.events.map((e) => e.atSeconds);
      expect(times).toEqual(expected);
      expect(times[0]).toBe(0);
      for (let i = 1; i < times.length; i++) {
        expect(times[i]).toBeGreaterThanOrEqual(times[i - 1] ?? Infinity);
      }
      expect(log.durationSeconds).toBe(times[times.length - 1]);
      expect(log.durationSeconds).toBe(Math.max(...times));
    }
    // The generator reaches the case that matters: the engine's axis does step back.
    expect(stepsBack).toBeGreaterThan(200);
  });

  it("skew moves a time and nothing else: order, correct, first and rows follow seq", () => {
    const solution: Solution = new Map([
      [0, "A"],
      [1, "B"],
    ]);
    const words: Word[] = [{ number: 1, direction: "across", cells: [0, 1] }];
    const skewed = playLog(
      [ev(1, 0, "ada", "A", 5000), ev(2, 1, "bo", "B", 4000)],
      solution,
      words,
    );
    const straight = playLog(
      [ev(1, 0, "ada", "A", 5000), ev(2, 1, "bo", "B", 6000)],
      solution,
      words,
    );
    expect(skewed.events.map((e) => e.atSeconds)).toEqual([0, 0]);
    expect(straight.events.map((e) => e.atSeconds)).toEqual([0, 1]);
    const timeless = (log: PlayLog): unknown =>
      log.events.map((e) => ({ ...e, atSeconds: null }));
    expect(timeless(skewed)).toEqual(timeless(straight));
    expect(skewed.rows).toStrictEqual(straight.rows);
    expect(skewed.rows).toHaveLength(1);
  });
});

describe("playLog rows against a brute-force replay", () => {
  it("finished is the first keystroke at which a word is complete, over 200 seeded logs", () => {
    let rowsSeen = 0;
    let restoredSeen = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const next = lcg(seed);
      const events: SolveEvent[] = [];
      for (let i = 0; i < 60; i++) {
        const cell = Math.floor(next() * 9);
        const roll = next();
        const value =
          roll < 0.7
            ? (GRID_SOLUTION.get(cell) ?? null)
            : roll < 0.85
              ? "X"
              : null;
        events.push(
          ev(i + 1, cell, `u${Math.floor(next() * 3)}`, value, i * 900),
        );
      }
      const log = playLog(events, GRID_SOLUTION, GRID_WORDS);
      expect(log.rows).toStrictEqual(
        rowsByReplay(events, GRID_SOLUTION, GRID_WORDS),
      );
      rowsSeen += log.rows.length;
      // A correct, non-first keystroke after a word's row is a restoration with no row.
      const rowEvents = new Set(log.rows.map((r) => r.event));
      restoredSeen += log.events.filter(
        (e, i) => e.correct && !e.first && !rowEvents.has(i),
      ).length;
    }
    // The generator reaches the cases that matter: words finish, and squares are restored.
    expect(rowsSeen).toBeGreaterThan(200);
    expect(restoredSeen).toBeGreaterThan(200);
  });

  it("a completed game gives every word exactly one row, across before down", () => {
    // Fill the grid in order with a wrong letter and an erasure on the way, break a
    // finished corner, and restore it last.
    const letters = ["A", "B", "C", "D", "E", "F", "G", "H", "I"];
    const events: SolveEvent[] = [];
    let seq = 0;
    const type = (cell: number, userId: string, value: string | null): void => {
      seq += 1;
      events.push(ev(seq, cell, userId, value, seq * 1000));
    };
    type(4, "bo", "X");
    for (const [cell, letter] of letters.entries()) type(cell, "ada", letter);
    type(0, "bo", null);
    type(0, "bo", "A");

    const log = playLog(events, GRID_SOLUTION, GRID_WORDS);
    const named = log.rows.flatMap((r) =>
      r.clues.map((c) => `${c.number} ${c.direction}`),
    );
    expect([...named].sort()).toEqual(
      GRID_WORDS.map((w) => `${w.number} ${w.direction}`).sort(),
    );
    // Events: 0 is the wrong X; squares 0..8 are events 1..9; 10 erases; 11 restores.
    expect(log.rows).toStrictEqual([
      { event: 3, clues: [{ number: 1, direction: "across" }] },
      { event: 6, clues: [{ number: 4, direction: "across" }] },
      { event: 7, clues: [{ number: 1, direction: "down" }] },
      { event: 8, clues: [{ number: 2, direction: "down" }] },
      {
        event: 9,
        clues: [
          { number: 5, direction: "across" },
          { number: 3, direction: "down" },
        ],
      },
    ]);
    // The last keystroke restored square 0 and finished nothing.
    expect(log.events[11]).toMatchObject({ correct: true, first: false });
  });
});

describe("a square that is right in more than one way (PROTOCOL.md section 10)", () => {
  // HE or TA, all or nothing, with an X beside them.
  const solution: Solution = Object.assign(
    new Map([
      [0, "H"],
      [1, "E"],
      [2, "X"],
    ]),
    {
      either: [
        {
          cells: [0, 1],
          ways: [
            ["H", "E"],
            ["T", "A"],
          ],
        },
      ],
    },
  );
  const words: Word[] = [{ number: 1, direction: "across", cells: [0, 1, 2] }];
  const typed = (letters: readonly (readonly [number, string])[]): PlayLog =>
    playLog(
      letters.map(([cell, value], i) => ({
        seq: i + 1,
        cell,
        userId: "u1",
        value,
        at: i * 1000,
      })),
      solution,
      words,
    );

  it("a keystroke is right in either way, and wrong in neither", () => {
    const { events } = typed([
      [0, "T"],
      [0, "H"],
      [0, "Q"],
    ]);
    expect(events.map((event) => event.correct)).toEqual([true, true, false]);
  });

  it("a word is finished once all of it is right in one way, not half in each", () => {
    const { rows } = typed([
      [0, "T"],
      [1, "E"],
      [2, "X"],
      [1, "A"],
    ]);
    expect(rows).toEqual([
      { event: 3, clues: [{ number: 1, direction: "across" }] },
    ]);
  });
});
