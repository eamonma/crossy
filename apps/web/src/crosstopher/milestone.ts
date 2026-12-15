// The milestone glance: at half and at three quarters of a game's live fill, one black square next
// to the word just finished opens its eyes, glances at that word and closes, about a second (the
// owner's ruling of 2026-12-14). Once per milestone per game in a session, never under Reduce
// Motion, never in the replay, and the fill that finishes the board is the finish wake's alone.
// Pinned by vectors/crosstopher/milestone-wake.json; FinishWake.tsx draws it with the glance's
// beats. Small and dependency free but the gaze: it runs in the room, in the main bundle.
import { gazeToward } from "./gaze";
import type { WakeBoard } from "./wakeChooser";

export const MILESTONES = [0.5, 0.75] as const;

export interface Word {
  readonly direction: "across" | "down";
  /** In reading order. */
  readonly cells: readonly number[];
}

export interface MilestoneWake {
  readonly block: number;
  /** Where he looks: the middle of the word, as a gaze vector. */
  readonly gaze: [number, number];
  /** The highest milestone this glance plays. */
  readonly milestone: number;
  readonly word: Word;
}

/** A string store: sessionStorage in a browser, a map in tests. Either call may throw. */
export interface KeyValue {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

/** The milestones played for each game in this session: once per milestone per game. */
export function spentMemory(store: KeyValue): {
  read(gameId: string): number[];
  write(gameId: string, spent: readonly number[]): void;
} {
  const key = (gameId: string): string => `crossy:milestones:${gameId}`;
  return {
    read(gameId) {
      try {
        const v: unknown = JSON.parse(store.get(key(gameId)) ?? "[]");
        return Array.isArray(v)
          ? v.filter((x): x is number => typeof x === "number")
          : [];
      } catch {
        return [];
      }
    },
    write(gameId, spent) {
      try {
        store.set(key(gameId), JSON.stringify(spent));
      } catch {
        // Denied: the page's own watch still keeps each to once.
      }
    },
  };
}

/** In cells, as the finish wake: a word next door draws a clear look, a far one the full stop. */
const REACH_CELLS = 1.2;

/** Every word: a maximal run of open squares along a row or a column, two or more long. */
export function boardWords(board: WakeBoard): Word[] {
  const { cols, rows, blocks } = board;
  const out: Word[] = [];
  const run = (direction: Word["direction"], cells: number[]): void => {
    if (cells.length >= 2) out.push({ direction, cells });
  };
  for (let r = 0; r < rows; r++) {
    let cur: number[] = [];
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (blocks.has(i)) {
        run("across", cur);
        cur = [];
      } else cur.push(i);
    }
    run("across", cur);
  }
  for (let c = 0; c < cols; c++) {
    let cur: number[] = [];
    for (let r = 0; r < rows; r++) {
      const i = r * cols + c;
      if (blocks.has(i)) {
        run("down", cur);
        cur = [];
      } else cur.push(i);
    }
    run("down", cur);
  }
  return out;
}

/**
 * The block nearest a word: the least distance between centres from the block to any of its
 * squares, ties going to a block in the word's own line, then to the lower index.
 */
export function blockBeside(board: WakeBoard, word: Word): number | null {
  const { cols } = board;
  const first = word.cells[0]!;
  let best: number | null = null;
  let bestKey: [number, number, number] | null = null;
  for (const b of board.blocks) {
    const br = Math.floor(b / cols);
    const bc = b % cols;
    let d = Infinity;
    for (const i of word.cells)
      d = Math.min(d, Math.hypot(Math.floor(i / cols) - br, (i % cols) - bc));
    const inLine =
      word.direction === "across"
        ? br === Math.floor(first / cols)
        : bc === first % cols;
    const key: [number, number, number] = [d, inLine ? 0 : 1, b];
    if (bestKey === null || less(key, bestKey)) {
      best = b;
      bestKey = key;
    }
  }
  return best;
}

function less(a: readonly number[], b: readonly number[]): boolean {
  for (let i = 0; i < a.length; i++) {
    if (Math.abs(a[i]! - b[i]!) > 1e-9) return a[i]! < b[i]!;
  }
  return false;
}

/** Reads a game's live fills, in order, for the glances. */
export class MilestoneWatch {
  private readonly filled: Set<number>;
  private readonly spentSet: Set<number>;
  private readonly pending = new Set<number>();
  private readonly open: number;
  /** Each square's words: across first. */
  private readonly wordsOf = new Map<number, Word[]>();

  constructor(
    private readonly board: WakeBoard,
    filled: Iterable<number>,
    spent: Iterable<number> = [],
  ) {
    this.filled = new Set(filled);
    this.spentSet = new Set(spent);
    this.open = board.cols * board.rows - board.blocks.size;
    for (const w of boardWords(board))
      for (const i of w.cells) {
        const list = this.wordsOf.get(i) ?? [];
        list.push(w);
        this.wordsOf.set(i, list);
      }
    for (const list of this.wordsOf.values())
      list.sort((a, b) =>
        a.direction === b.direction ? 0 : a.direction === "across" ? -1 : 1,
      );
  }

  /** The milestones played (or passed under Reduce Motion) so far. */
  get spent(): number[] {
    return [...this.spentSet];
  }

  /** The board as it stands now: a room's snapshot can change it between live fills. */
  reseed(filled: Iterable<number>): void {
    this.filled.clear();
    for (const i of filled) this.filled.add(i);
  }

  /** A live fill: `cell` now holds a letter (`filled`) or is empty. The glance it plays, if any. */
  step(cell: number, filled: boolean, reduce: boolean): MilestoneWake | null {
    if (this.board.blocks.has(cell)) return null;
    const before = this.filled.size;
    const was = this.filled.has(cell);
    if (filled) this.filled.add(cell);
    else this.filled.delete(cell);
    const after = this.filled.size;

    for (const p of MILESTONES) {
      if (this.spentSet.has(p) || this.pending.has(p)) continue;
      const at = Math.ceil(p * this.open);
      if (before < at && after >= at) this.pending.add(p);
    }
    if (this.pending.size === 0) return null;

    // The finish: the finish wake's moment, and nothing waits past it.
    if (after === this.open) return this.spend(null);
    if (!filled || was) return null;
    const word = (this.wordsOf.get(cell) ?? []).find((w) =>
      w.cells.every((i) => this.filled.has(i)),
    );
    if (!word) return null;
    if (reduce) return this.spend(null);
    return this.spend(word);
  }

  private spend(word: Word | null): MilestoneWake | null {
    const milestone = Math.max(...this.pending);
    for (const p of this.pending) this.spentSet.add(p);
    this.pending.clear();
    return word === null ? null : glanceAt(this.board, word, milestone);
  }
}

/** The glance at a word: the block nearest it, looking at its middle. Null with no block. */
export function glanceAt(
  board: WakeBoard,
  word: Word,
  milestone: number,
): MilestoneWake | null {
  const block = blockBeside(board, word);
  if (block === null) return null;
  const { cols } = board;
  let mc = 0;
  let mr = 0;
  for (const i of word.cells) {
    mc += i % cols;
    mr += Math.floor(i / cols);
  }
  mc /= word.cells.length;
  mr /= word.cells.length;
  const dx = mc - (block % cols);
  const dy = mr - Math.floor(block / cols);
  return { block, milestone, word, gaze: gazeToward(dx, dy, REACH_CELLS) };
}
