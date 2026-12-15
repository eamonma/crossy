// The clue list of a finished room (ENDGAME-WEB-ROOM-PROTO.md, "The clue list is a page"): a page
// of the column after Paper and Story, every clue in the puzzle's order. Each row hangs the time
// the log has its word finished, then its tag and clue, the word as it stood on its owners'
// washes, and how many wrong letters went into it. So the list is an index of moments: choosing a
// row opens that word's Story (EndgamePlayer.openClue).
//
// Every fact is read off what Story reads, so the two never disagree: the finished time is the
// first word row that has the word (EndgamePlayer.partsOf), the letters are that row's chips, and
// a wrong letter is one of the word's keystrokes that typed a letter and was not correct. Nobody
// is named: a word row names nobody, and the chips' tint is the only trace of who. Pure.
import { Copy } from "@crossy/copy/web";
import type { Clue } from "../domain/types";
import { referencedKeys } from "../ui/clueRefs";
import type { LogRow, RowWord } from "./logRows";
import { wordKey } from "./logRows";
import { clockDigits } from "./sentences";
import type { Keystroke } from "./wire";

export interface WordFacts {
  readonly clue: Clue;
  /** `wordKey`: "17-across". */
  readonly key: string;
  /** Solve-clock seconds of the keystroke the log has finishing the word, or null. */
  readonly at: number | null;
  /** The word as it stood when it was finished, each square with its owner. */
  readonly word: RowWord | null;
  /** Wrong letters typed in the word's squares over the whole solve. */
  readonly wrong: number;
}

/** Each clue's facts, in the order given. */
export function wordFacts(
  clues: readonly Clue[],
  rows: readonly LogRow[],
  events: readonly Keystroke[],
): WordFacts[] {
  const finished = new Map<string, { at: number; word: RowWord }>();
  for (const row of rows)
    if (row.kind === "word")
      for (const word of row.words) {
        const k = wordKey(word.clue);
        if (!finished.has(k)) finished.set(k, { at: row.t, word });
      }
  const wrongIn = new Map<number, number>();
  for (const e of events)
    if (e.value !== null && !e.correct)
      wrongIn.set(e.cell, (wrongIn.get(e.cell) ?? 0) + 1);
  return clues.map((clue) => {
    const key = wordKey(clue);
    const f = finished.get(key);
    let wrong = 0;
    for (const cell of new Set(clue.cells)) wrong += wrongIn.get(cell) ?? 0;
    return { clue, key, at: f?.at ?? null, word: f?.word ?? null, wrong };
  });
}

export interface ClueRow extends Omit<WordFacts, "wrong"> {
  readonly tag: string;
  /** Clock digits, or empty for a word the log never finished. */
  readonly time: string;
  /** "2 wrong letters", or empty for a word that went in clean. */
  readonly wrong: string;
  /** What a screen reader hears: the name, the clue, the time, the count. */
  readonly spoken: string;
  /** What hovering or focusing the row lights: the word, and the words its clue names. */
  readonly lit: readonly number[];
}

export interface ClueSection {
  readonly direction: "across" | "down";
  readonly rows: readonly ClueRow[];
}

/** The page's rows: Across, then Down, each in the puzzle's order. */
export function clueSections(
  across: readonly Clue[],
  down: readonly Clue[],
  rows: readonly LogRow[],
  events: readonly Keystroke[],
): ClueSection[] {
  const cellsOf = new Map<string, readonly number[]>();
  for (const c of [...across, ...down])
    cellsOf.set(`${c.direction}-${c.number}`, c.cells);
  const toRow = (f: WordFacts): ClueRow => {
    const { number, direction, text } = f.clue;
    const name = Copy.solve.clueName({ number, direction });
    const time = f.at === null ? "" : clockDigits(f.at);
    const wrong =
      f.wrong > 0 ? Copy.endgame.clues.wrong({ count: f.wrong }) : "";
    const parts = [
      text ? Copy.endgame.word.heading({ label: name, clue: text }) : name,
    ];
    if (time) parts.push(Copy.endgame.word.finishedAt({ time }));
    if (wrong) parts.push(wrong);
    const lit = [...f.clue.cells];
    for (const ref of referencedKeys(f.clue, across, down))
      lit.push(...(cellsOf.get(ref) ?? []));
    return {
      clue: f.clue,
      key: f.key,
      at: f.at,
      word: f.word,
      tag: Copy.solve.clueTag({ number, direction }),
      time,
      wrong,
      spoken: parts.reduce((before, after) =>
        Copy.endgame.clues.spokenJoin({ before, after }),
      ),
      lit,
    };
  };
  return [
    { direction: "across", rows: wordFacts(across, rows, events).map(toRow) },
    { direction: "down", rows: wordFacts(down, rows, events).map(toRow) },
  ];
}

/** The row a key moves focus to, from row `at` of `count` (-1 when none has focus), or null for
 * a key the rows leave alone. */
export function stepRow(key: string, at: number, count: number): number | null {
  if (count === 0) return null;
  switch (key) {
    case "ArrowDown":
      return Math.min(count - 1, at + 1);
    case "ArrowUp":
      return Math.max(0, at - 1);
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

/** The row focus lands on as the page opens: the word open in Story, else the first clue. */
export function firstFocus(
  sections: readonly ClueSection[],
  open: string | null,
): string | null {
  const all = sections.flatMap((s) => s.rows);
  return all.find((r) => r.key === open)?.key ?? all[0]?.key ?? null;
}
