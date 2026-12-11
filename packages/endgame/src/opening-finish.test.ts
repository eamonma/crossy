/**
 * Runs openingAndFinish against vectors/endgame/opening-finish.json, the golden written before
 * the function (CLAUDE.md house rule; design/post-game/ENDGAME.md sections 5.2, 5.4 and 8), then
 * covers what the vectors do not reach: that each hand-written log is one playLog could return,
 * the INV-6 shape of a pick, purity, agreement with playLog over the play-log vectors, and the
 * shipped numbers.
 *
 * A narrow per-file reader, like play-log.test.ts: it reads the one file, runs the function on
 * each case's `given`, and deep-equals the whole result against the case's `then`.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { SolveEvent } from "@crossy/engine";
import {
  openingAndFinish,
  PICKER_NUMBERS,
  PICKER_VERSION,
  playLog,
} from "./index";
import type { EndgamePick, PickerNumbers, PlayLog, Word } from "./index";

const here = dirname(fileURLToPath(import.meta.url));
const vectors = resolve(here, "../../../vectors/endgame");

interface OpeningFinishCase {
  readonly name: string;
  readonly intent: string;
  readonly given: {
    readonly numbers: PickerNumbers;
    readonly words: Word[];
    readonly log: PlayLog;
  };
  readonly then: EndgamePick[];
}

const cases = JSON.parse(
  readFileSync(resolve(vectors, "opening-finish.json"), "utf8"),
) as OpeningFinishCase[];

/** Every string anywhere in a value, however deep. */
function stringsIn(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(stringsIn);
  if (value !== null && typeof value === "object") {
    return Object.values(value).flatMap(stringsIn);
  }
  return [];
}

/**
 * The rows a log's own events imply, by the rule of ENDGAME.md section 4: a word is finished
 * at the first keystroke at which every one of its squares has a correct standing letter.
 * Written apart from play-log.ts on purpose, so a hand-written `given.log` is checked against
 * the rule and not against the code under test.
 */
function rowsOf(log: PlayLog, words: readonly Word[]): PlayLog["rows"] {
  const ordered = [...words].sort(
    (a, b) =>
      Number(a.direction === "down") - Number(b.direction === "down") ||
      a.number - b.number,
  );
  const stands = new Map<number, boolean>();
  const done = new Set<Word>();
  const rows: PlayLog["rows"] = [];
  log.events.forEach((event, index) => {
    stands.set(event.cell, event.correct);
    const clues = ordered
      .filter(
        (word) =>
          !done.has(word) &&
          word.cells.includes(event.cell) &&
          word.cells.every((cell) => stands.get(cell) === true),
      )
      .map((word) => {
        done.add(word);
        return { number: word.number, direction: word.direction };
      });
    if (clues.length > 0) rows.push({ event: index, clues });
  });
  return rows;
}

describe("vectors/endgame/opening-finish.json", () => {
  it("holds cases, each named once", () => {
    expect(cases.length).toBeGreaterThan(0);
    expect(new Set(cases.map((c) => c.name)).size).toBe(cases.length);
  });

  it("every given log is one playLog could return: its clock, its placements and its rows", () => {
    for (const c of cases) {
      const { log, words } = c.given;
      const times = log.events.map((e) => e.atSeconds);
      expect(times, c.name).toEqual([...times].sort((a, b) => a - b));
      expect(times[0] ?? 0, c.name).toBe(0);
      expect(log.durationSeconds, c.name).toBe(times.at(-1) ?? 0);
      // A placement is a square's first correct keystroke, and only that.
      const placed = new Set<number>();
      for (const event of log.events) {
        const first = event.correct && !placed.has(event.cell);
        expect(event.first, c.name).toBe(first);
        if (first) placed.add(event.cell);
        expect(event.correct && event.value === null, c.name).toBe(false);
      }
      expect(log.rows, c.name).toEqual(rowsOf(log, words));
    }
  });

  for (const c of cases) {
    it(c.name, () => {
      expect(
        openingAndFinish(c.given.log, c.given.words, c.given.numbers),
      ).toStrictEqual(c.then);
    });
  }

  it("covers the last keystroke finishing two words, one and none, and both forms of the opening", () => {
    const finished = new Set<number>();
    const firstWord = new Set<boolean>();
    for (const c of cases) {
      for (const pick of c.then) {
        if (pick.kind === "last-square") finished.add(pick.finished.length);
        if (pick.kind === "first-square")
          firstWord.add(pick.firstWord !== null);
      }
    }
    expect([...finished].sort()).toEqual([0, 1, 2]);
    expect([...firstWord].sort()).toEqual([false, true]);
    // The lead-in number is an input: more than one value of it is exercised.
    expect(
      new Set(cases.map((c) => c.given.numbers.leadSeconds)).size,
    ).toBeGreaterThan(1);
  });
});

// The 2 by 2 grid of the vectors: 1 Across [0, 1], 3 Across [2, 3], 1 Down [0, 2], 2 Down [1, 3].
const WORDS: Word[] = [
  { number: 1, direction: "across", cells: [0, 1] },
  { number: 3, direction: "across", cells: [2, 3] },
  { number: 1, direction: "down", cells: [0, 2] },
  { number: 2, direction: "down", cells: [1, 3] },
];
const SOLUTION = new Map([
  [0, "A"],
  [1, "B"],
  [2, "C"],
  [3, "D"],
]);
function ev(
  seq: number,
  cell: number,
  userId: string,
  value: string | null,
  at: number,
): SolveEvent {
  return { seq, cell, userId, value, at };
}
// A wrong letter, an erasure, then the four squares; the last finishes two words.
const EVENTS = [
  ev(1, 1, "bo", "X", 1_000),
  ev(2, 1, "bo", null, 2_000),
  ev(3, 0, "ada", "A", 7_400),
  ev(4, 1, "bo", "B", 9_000),
  ev(5, 2, "ada", "C", 10_000),
  ev(6, 3, "bo", "D", 21_000),
];

describe("openingAndFinish and INV-6", () => {
  const log = playLog(EVENTS, SOLUTION, WORDS);
  const picks = openingAndFinish(log, WORDS, PICKER_NUMBERS);

  it("INV-6: a pick holds no letter: every string in it is a user id, a direction, a slot or a kind", () => {
    expect(picks).toHaveLength(2);
    const allowed = new Set([
      "ada",
      "bo",
      "across",
      "down",
      "opening",
      "finish",
      "first-square",
      "last-square",
    ]);
    for (const s of stringsIn(picks)) expect(allowed.has(s)).toBe(true);
    // The log it was computed from does hold the letters; none crossed.
    const wire = JSON.stringify(picks);
    for (const letter of ["X", "A", "B", "C", "D"]) {
      expect(wire).not.toContain(`"${letter}"`);
    }
  });

  it("INV-6: a pick has the six common fields and its kind's facts, and no other", () => {
    const common = [
      "atSeconds",
      "cells",
      "fromSeconds",
      "kind",
      "playFromSeconds",
      "slot",
    ];
    const [opening, finish] = picks;
    expect(Object.keys(opening!).sort()).toEqual(
      [...common, "clue", "firstWord", "userId"].sort(),
    );
    expect(Object.keys(finish!).sort()).toEqual(
      [...common, "clue", "finished", "userId"].sort(),
    );
  });
});

describe("openingAndFinish and INV-9", () => {
  it("INV-9: frozen inputs are read, never written, and the same inputs give the same picks twice", () => {
    const freeze = <T>(value: T): T => {
      if (value !== null && typeof value === "object") {
        for (const inner of Object.values(value)) freeze(inner);
        Object.freeze(value);
      }
      return value;
    };
    const log = freeze(playLog(EVENTS, SOLUTION, WORDS));
    const words = freeze(WORDS.map((w) => ({ ...w, cells: [...w.cells] })));
    const numbers = freeze({ ...PICKER_NUMBERS });
    const before = JSON.stringify([log, words, numbers]);
    const once = openingAndFinish(log, words, numbers);
    expect(once).toHaveLength(2);
    expect(JSON.stringify([log, words, numbers])).toBe(before);
    expect(openingAndFinish(log, words, numbers)).toStrictEqual(once);
  });
});

describe("openingAndFinish over playLog", () => {
  interface PlayLogCase {
    readonly name: string;
    readonly given: { readonly words: Word[] };
    readonly then: PlayLog;
  }
  const logs = JSON.parse(
    readFileSync(resolve(vectors, "play-log.json"), "utf8"),
  ) as PlayLogCase[];

  it("over every play-log vector: the opening is the first placement, the finish the last keystroke, and lead-ins never overlap", () => {
    let openings = 0;
    let finishes = 0;
    for (const c of logs) {
      const log = c.then;
      const picks = openingAndFinish(log, c.given.words, PICKER_NUMBERS);
      let previousAt = 0;
      for (const pick of picks) {
        // ENDGAME.md section 5.4: no earlier than the previous pick, no earlier than 0, no
        // later than the pick itself.
        expect(pick.playFromSeconds, c.name).toBeGreaterThanOrEqual(previousAt);
        expect(pick.playFromSeconds, c.name).toBeLessThanOrEqual(
          pick.atSeconds,
        );
        expect(pick.fromSeconds, c.name).toBe(pick.atSeconds);
        previousAt = pick.atSeconds;
      }
      for (const pick of picks) {
        if (pick.kind === "first-square") {
          openings += 1;
          const placement = log.events.find((e) => e.first);
          expect(pick.cells, c.name).toEqual([placement!.cell]);
          expect(pick.userId, c.name).toBe(placement!.userId);
          expect(pick.atSeconds, c.name).toBe(placement!.atSeconds);
          const row = log.rows[0];
          expect(pick.firstWord, c.name).toEqual(
            row === undefined
              ? null
              : {
                  clue: row.clues[0],
                  atSeconds: log.events[row.event]!.atSeconds,
                },
          );
        } else {
          finishes += 1;
          const last = log.events.at(-1)!;
          expect(last.correct, c.name).toBe(true);
          expect(pick.cells, c.name).toEqual([last.cell]);
          expect(pick.userId, c.name).toBe(last.userId);
          expect(pick.atSeconds, c.name).toBe(log.durationSeconds);
          expect(pick.finished, c.name).toEqual(
            log.rows.find((r) => r.event === log.events.length - 1)?.clues ??
              [],
          );
        }
      }
      // At most one of each, the opening first.
      expect(["", "opening", "finish", "opening,finish"], c.name).toContain(
        picks.map((p) => p.slot).join(","),
      );
    }
    // The play-log vectors do reach both picks.
    expect(openings).toBeGreaterThan(5);
    expect(finishes).toBeGreaterThan(5);
  });
});

describe("the picker's shipped numbers (ENDGAME.md sections 5.7 and 8)", () => {
  it("PICKER_VERSION is 0: the opening and the finish only, which no rule chose", () => {
    expect(PICKER_VERSION).toBe(0);
  });

  it("PICKER_NUMBERS holds the numbers this version reads, each equal to section 5.7's row", () => {
    const spec = readFileSync(
      resolve(here, "../../../design/post-game/ENDGAME.md"),
      "utf8",
    );
    // `| LEAD                | 2.5 s | the lead-in before an instant pick |`
    const lead = /^\| LEAD\s*\| ([0-9.]+) s\s*\|/m.exec(spec);
    expect(lead).not.toBeNull();
    expect(PICKER_NUMBERS).toStrictEqual({ leadSeconds: Number(lead![1]) });
    expect(PICKER_NUMBERS.leadSeconds).toBe(2.5);
  });
});
