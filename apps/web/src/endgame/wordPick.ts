// Which word a tap on a white square opens at rest or paused (ENDGAME-SURFACE.md section 2.7), a
// port of iOS's EndgameWordPick. The first of these that applies:
//
// 1. the same square again, while the word it opened is open: the crossing word;
// 2. a square in the word under the line: that word (a pick row's lit squares open the first word
//    its sentences name through the square);
// 3. a word open: the square's word in the same direction;
// 4. first touch: the word that finished first through the square, else Across.
//
// It reads only the rows and the words, so it is the device's.
import type { GridWord, LogRow } from "./logRows";
import type { ClueRef } from "./wire";

const same = (a: ClueRef, b: ClueRef) =>
  a.number === b.number && a.direction === b.direction;

/** The keystroke that first finished a word, from the rows the server sent. */
function finishedAt(clue: ClueRef, rows: readonly LogRow[]): number | null {
  let best: number | null = null;
  for (const row of rows)
    if (row.kind === "word" && row.words.some((w) => same(w.clue, clue)))
      best = best === null ? row.event : Math.min(best, row.event);
  return best;
}

export function pickWord(
  cell: number,
  words: readonly GridWord[],
  rows: readonly LogRow[],
  line: LogRow | null,
  open: ClueRef | null,
  tapped: number | null,
): GridWord | null {
  const through = words.filter((w) => w.cells.includes(cell));
  if (through.length === 0) return null;
  const named = (c: ClueRef) => through.find((w) => same(w, c)) ?? null;

  // 1. The same square again: the crossing word.
  if (open !== null && tapped === cell) {
    const current = named(open);
    if (current !== null)
      return through.find((w) => w.direction !== open.direction) ?? current;
  }
  // 2. The line's word.
  if (line?.kind === "word") {
    for (const w of line.words) {
      const hit = named(w.clue);
      if (hit !== null) return hit;
    }
  } else if (line?.kind === "pick" && line.pick.pick.cells.includes(cell)) {
    for (const c of line.pick.clues) {
      const hit = named(c);
      if (hit !== null) return hit;
    }
  }
  // 3. The open word's direction.
  if (open !== null) {
    const kept = through.find((w) => w.direction === open.direction);
    if (kept) return kept;
  }
  // 4. The word that finished first, else Across.
  const across = through.find((w) => w.direction === "across") ?? null;
  const down = through.find((w) => w.direction === "down") ?? null;
  if (across === null || down === null) return across ?? down;
  const a = finishedAt(across, rows);
  const d = finishedAt(down, rows);
  if (a !== null && d !== null) return d < a ? down : across;
  if (a === null && d !== null) return down;
  return across;
}
