// The finished room's clue list, a page of the column: every clue in the puzzle's order, and for
// each word the time the log has it finished, its letters as they stood then, and how many wrong
// letters went into its squares. Choosing a row opens that word's Story by its clue.
import { describe, expect, it } from "vitest";
import type { Clue } from "../domain/types";
import { endgameFixture } from "../demo/endgameFixtures";
import { clueSections, firstFocus, stepRow, wordFacts } from "./clueList";
import type { LogRow, RowWord } from "./logRows";
import { buildPlayLog } from "./playLog";
import { EndgamePlayer } from "./player";
import type { PlayerRoom } from "./player";
import type { Keystroke } from "./wire";

// A small room by hand. Squares 0 1 2 / 3 4 5; 1A is 0 1 2, 4A is 3 4 5 (never finished),
// 1D is 0 3 and 2D is 1 4.
const ACROSS: Clue[] = [
  { number: 1, direction: "across", cells: [0, 1, 2], text: "Canyon reply" },
  { number: 4, direction: "across", cells: [3, 4, 5], text: "See 1-Across" },
];
const DOWN: Clue[] = [
  { number: 1, direction: "down", cells: [0, 3], text: "Opposite of yes" },
  { number: 2, direction: "down", cells: [1, 4] },
];

const key = (
  cell: number,
  userId: string,
  value: string | null,
  atSeconds: number,
  correct: boolean,
): Keystroke => ({ cell, userId, value, atSeconds, correct, first: false });

const EVENTS: Keystroke[] = [
  key(0, "ada", "E", 1, true),
  key(1, "bo", "X", 2, false),
  key(1, "bo", null, 3, false),
  key(1, "bo", "C", 4, true),
  key(2, "ada", "H", 5, true),
  key(3, "ada", "N", 7, true),
  key(4, "bo", "Q", 8, false),
  key(4, "bo", "O", 9, true),
  key(2, "bo", "H", 20, true),
];

const chip = (letter: string, owner: string) => ({ letter, owner });
const ONE_ACROSS: RowWord = {
  clue: { number: 1, direction: "across" },
  cells: [0, 1, 2],
  chips: [chip("E", "ada"), chip("C", "bo"), chip("H", "ada")],
};
const ONE_DOWN: RowWord = {
  clue: { number: 1, direction: "down" },
  cells: [0, 3],
  chips: [chip("E", "ada"), chip("N", "ada")],
};
const TWO_DOWN: RowWord = {
  clue: { number: 2, direction: "down" },
  cells: [1, 4],
  chips: [chip("C", "bo"), chip("O", "bo")],
};
const LATER_ONE_ACROSS: RowWord = { ...ONE_ACROSS, chips: [] };

const ROWS: LogRow[] = [
  { kind: "word", t: 5, event: 4, words: [ONE_ACROSS] },
  { kind: "word", t: 7, event: 5, words: [ONE_DOWN] },
  { kind: "word", t: 9, event: 7, words: [TWO_DOWN] },
  // A later row naming 1A again: the list keeps the first, as Story does.
  { kind: "word", t: 20, event: 8, words: [LATER_ONE_ACROSS] },
  { kind: "end", t: 20 },
];

describe("a word's facts", () => {
  const facts = wordFacts([...ACROSS, ...DOWN], ROWS, EVENTS);
  const of = (k: string) => facts.find((f) => f.key === k)!;

  it("keep the puzzle's order, one for every clue", () => {
    expect(facts.map((f) => f.key)).toEqual([
      "1-across",
      "4-across",
      "1-down",
      "2-down",
    ]);
  });

  it("take the time and the letters from the first row of the log that finished the word", () => {
    expect(of("1-across").at).toBe(5);
    expect(of("1-across").word).toBe(ONE_ACROSS);
    expect(of("1-down").at).toBe(7);
    expect(of("2-down").word).toBe(TWO_DOWN);
  });

  it("have no time and no letters for a word no row finished", () => {
    expect(of("4-across").at).toBeNull();
    expect(of("4-across").word).toBeNull();
  });

  it("count every wrong letter typed in the word's squares, an erasure never", () => {
    expect(of("1-across").wrong).toBe(1);
    expect(of("4-across").wrong).toBe(1);
    expect(of("1-down").wrong).toBe(0);
    // A wrong letter in a crossing square counts for both words through it.
    expect(of("2-down").wrong).toBe(2);
  });
});

describe("the page's rows", () => {
  const sections = clueSections(ACROSS, DOWN, ROWS, EVENTS);
  const row = (k: string) =>
    sections.flatMap((s) => s.rows).find((r) => r.key === k)!;

  it("are Across, then Down, each in the puzzle's order", () => {
    expect(sections.map((s) => s.direction)).toEqual(["across", "down"]);
    expect(sections[0]!.rows.map((r) => r.tag)).toEqual(["1A", "4A"]);
    expect(sections[1]!.rows.map((r) => r.tag)).toEqual(["1D", "2D"]);
  });

  it("hang the finished time in clock digits, and nothing for a word never finished", () => {
    expect(row("1-across").time).toBe("0:05");
    expect(row("4-across").time).toBe("");
  });

  it("say how many wrong letters a word took, and nothing for one that went in clean", () => {
    expect(row("1-across").wrong).toBe("1 wrong letter");
    expect(row("2-down").wrong).toBe("2 wrong letters");
    expect(row("1-down").wrong).toBe("");
  });

  it("speak the name, the clue, the time and the count, and name nobody", () => {
    expect(row("1-across").spoken).toBe(
      "1 Across. Canyon reply. Finished 0:05. 1 wrong letter",
    );
    expect(row("1-down").spoken).toBe("1 Down. Opposite of yes. Finished 0:07");
    // No clue text: the name alone leads.
    expect(row("2-down").spoken).toBe("2 Down. Finished 0:09. 2 wrong letters");
    expect(row("4-across").spoken).toBe(
      "4 Across. See 1-Across. 1 wrong letter",
    );
    for (const s of sections)
      for (const r of s.rows) {
        expect(r.spoken).not.toMatch(/ada|bo\b/i);
      }
  });

  it("light the word's squares, and the squares of the words its clue names", () => {
    expect(row("1-across").lit).toEqual([0, 1, 2]);
    expect(row("4-across").lit).toEqual([3, 4, 5, 0, 1, 2]);
  });
});

describe("the keys between rows", () => {
  it("move one row down and up, and stop at the ends", () => {
    expect(stepRow("ArrowDown", 0, 5)).toBe(1);
    expect(stepRow("ArrowDown", 4, 5)).toBe(4);
    expect(stepRow("ArrowUp", 3, 5)).toBe(2);
    expect(stepRow("ArrowUp", 0, 5)).toBe(0);
  });

  it("go to the first and the last row on Home and End", () => {
    expect(stepRow("Home", 3, 5)).toBe(0);
    expect(stepRow("End", 1, 5)).toBe(4);
  });

  it("start from the top when no row has focus", () => {
    expect(stepRow("ArrowDown", -1, 5)).toBe(0);
  });

  it("leave every other key alone", () => {
    expect(stepRow("Enter", 2, 5)).toBeNull();
    expect(stepRow("a", 2, 5)).toBeNull();
    expect(stepRow("ArrowDown", 0, 0)).toBeNull();
  });
});

describe("where focus lands when the page opens", () => {
  const sections = clueSections(ACROSS, DOWN, ROWS, EVENTS);

  it("on the word open in Story", () => {
    expect(firstFocus(sections, "2-down")).toBe("2-down");
  });

  it("on the first clue when no word is open, or the open one is not listed", () => {
    expect(firstFocus(sections, null)).toBe("1-across");
    expect(firstFocus(sections, "99-down")).toBe("1-across");
  });

  it("nowhere in a puzzle with no clues", () => {
    expect(firstFocus(clueSections([], [], ROWS, EVENTS), null)).toBeNull();
  });
});

function engine(): EndgamePlayer {
  const f = endgameFixture("four");
  const room: PlayerRoom = {
    puzzle: f.puzzle,
    members: f.members.map(({ userId, name, color }) => ({
      userId,
      name,
      color,
    })),
    log: buildPlayLog(f.keystrokes),
    finished: f.keystrokes.rows,
    picks: f.picks,
    words: [...f.puzzle.acrossClues, ...f.puzzle.downClues],
  };
  return new EndgamePlayer(room, false, () => {});
}

describe("on a whole room", () => {
  const e = engine();
  const { acrossClues, downClues } = e.room.puzzle;
  const facts = wordFacts([...acrossClues, ...downClues], e.rows, e.log.events);

  it("a word the log finished has its time and its letters, one chip a square", () => {
    expect(facts).toHaveLength(acrossClues.length + downClues.length);
    const timed = facts.filter((f) => f.at !== null);
    expect(timed.length).toBeGreaterThan(facts.length / 2);
    for (const f of facts) {
      expect(f.word === null, f.key).toBe(f.at === null);
      if (f.word) expect(f.word.chips.length, f.key).toBe(f.clue.cells.length);
    }
  });

  it("agrees with the word's Story: the same finished time, the same letters typed", () => {
    for (const f of facts) {
      const story = e.partsOf(f.clue).story;
      expect(f.at, f.key).toBe(story.finishedAt);
      const wrong = story.keys.filter(
        (k) => k.value !== null && !k.correct,
      ).length;
      expect(f.wrong, f.key).toBe(wrong);
    }
  });
});

describe("choosing a clue", () => {
  it("opens that word's Story, by its clue", () => {
    const e = engine();
    const clue = e.room.puzzle.downClues[1]!;
    expect(e.openClue(clue)).toBe(true);
    expect(e.getSnapshot().storyKey).toBe(`${clue.number}-${clue.direction}`);
    expect(e.story?.parts.word.cells).toEqual(clue.cells);
  });

  it("from an open word, moves Story to the chosen one", () => {
    const e = engine();
    const [first, second] = e.room.puzzle.acrossClues;
    e.openClue(first!);
    e.openClue(second!);
    expect(e.getSnapshot().storyKey).toBe(
      `${second!.number}-${second!.direction}`,
    );
  });

  it("pauses play, and play resumes when the word closes, as a board tap does", () => {
    const e = engine();
    e.play();
    e.openClue(e.room.puzzle.acrossClues[0]!);
    expect(e.getSnapshot().playing).toBe(false);
    e.closeWord();
    expect(e.getSnapshot().playing).toBe(true);
  });

  it("opens nothing for a clue the room does not hold", () => {
    const e = engine();
    expect(e.openClue({ number: 999, direction: "down" })).toBe(false);
    expect(e.getSnapshot().storyKey).toBeNull();
  });
});
