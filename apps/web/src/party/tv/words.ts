// Each person's newest word, outlined on the TV's board in their colour. A live cursor says where a
// person is now; without one (a phone with presence off, a laptop gone idle) the word of their
// newest letter stands in, its direction read from the letter before it. So a room with no live
// cursors still shows who is where, at any size. Pure: the view feeds live fills in as they land
// (GameStore.subscribeLiveFill, with the writer from GameStore.writerOf).
import type { Cursor, Direction } from "@crossy/protocol";
import type { Clue, Puzzle } from "../../domain/types";

/** The puzzle as this module reads it. */
export type WordPuzzle = Pick<Puzzle, "cols" | "acrossClues" | "downClues">;

export interface FillMemory {
  /** Each writer's newest letters, oldest first, at most two. */
  readonly recent: ReadonlyMap<string, readonly number[]>;
  /** When the room's last letter landed or was erased (ms), null before any this TV saw. */
  readonly lastAt: number | null;
}

export const EMPTY_MEMORY: FillMemory = { recent: new Map(), lastAt: null };

/** The two letters a direction is read from. */
const KEEP = 2;

/** Fold one live fill into the memory. An erasure counts as the room's activity but moves no
 * one's word: the word stays where its person last wrote. */
export function noteFill(
  m: FillMemory,
  fill: { cell: number; by: string | null; filled: boolean },
  at: number,
): FillMemory {
  if (!fill.filled || fill.by === null) return { recent: m.recent, lastAt: at };
  const before = m.recent.get(fill.by) ?? [];
  const list =
    before[before.length - 1] === fill.cell
      ? before
      : [...before, fill.cell].slice(-KEEP);
  const recent = new Map(m.recent);
  recent.set(fill.by, list);
  return { recent, lastAt: at };
}

export interface NewestWord {
  readonly userId: string;
  /** The word's squares, in order. */
  readonly cells: readonly number[];
  /** The square the person is on: the cursor's, or their newest letter's. */
  readonly cell: number;
  /** 0 for the first person on this word; each next one is drawn a step inside. */
  readonly inset: number;
}

function wordAt(
  p: WordPuzzle,
  cell: number,
  direction: Direction,
): Clue | undefined {
  const find = (d: Direction) =>
    (d === "across" ? p.acrossClues : p.downClues).find((c) =>
      c.cells.includes(cell),
    );
  return find(direction) ?? find(direction === "across" ? "down" : "across");
}

/** The direction two letters in a row were written in: down when they share a column. */
function directionOf(p: WordPuzzle, cells: readonly number[]): Direction {
  const [prev, last] = cells.length >= 2 ? cells.slice(-2) : [];
  if (
    prev !== undefined &&
    last !== undefined &&
    prev % p.cols === last % p.cols
  )
    return "down";
  return "across";
}

/** The newest word of each of `people`, in their order, for those who have one. */
export function newestWords(
  p: WordPuzzle,
  people: readonly string[],
  cursors: ReadonlyMap<string, Cursor>,
  memory: FillMemory,
): readonly NewestWord[] {
  const seen = new Map<string, number>();
  const out: NewestWord[] = [];
  for (const userId of people) {
    const c = cursors.get(userId);
    const recent = memory.recent.get(userId) ?? [];
    const cell = c?.cell ?? recent[recent.length - 1];
    if (cell === undefined) continue;
    const word = wordAt(p, cell, c?.direction ?? directionOf(p, recent));
    if (word === undefined) continue;
    const key = word.cells.join(",");
    const inset = seen.get(key) ?? 0;
    seen.set(key, inset + 1);
    out.push({ userId, cells: word.cells, cell, inset });
  }
  return out;
}
