// Navigation: client-side cursor logic (DESIGN §5; the exact cases are the navigation
// vectors, PROTOCOL §13). Pure and fill-aware but never crossing the wire. Each named
// operation is pinned end to end by its own `when.op`, so both ports land identically
// and the caller-composition drift v2 shipped is foreclosed (vectors/README.md).

import type { Direction, Grid, Toward } from "./types";

function cellCount(grid: Grid): number {
  return grid.cols * grid.rows;
}

function isBlock(grid: Grid, cell: number): boolean {
  return grid.blocks.has(cell);
}

function inRange(grid: Grid, cell: number): boolean {
  return cell >= 0 && cell < cellCount(grid);
}

function strideOf(grid: Grid, direction: Direction): number {
  return direction === "across" ? 1 : grid.cols;
}

/** The smallest playable cell index, or 0 on a grid with none (the wrap/clamp target). */
function firstPlayable(grid: Grid): number {
  const n = cellCount(grid);
  for (let cell = 0; cell < n; cell += 1) if (!isBlock(grid, cell)) return cell;
  return 0;
}

/**
 * The cell one step along `direction` (delta -1 or +1), or null when that step would
 * leave the line: across stops at the row edges, down at the top and bottom grid edges.
 * This is the word-scan neighbor, which never crosses into another word's line.
 */
function lineNeighbor(
  grid: Grid,
  direction: Direction,
  cell: number,
  delta: number,
): number | null {
  if (direction === "across") {
    const col = cell % grid.cols;
    const next = col + delta;
    if (next < 0 || next >= grid.cols) return null;
    return cell + delta;
  }
  const row = Math.floor(cell / grid.cols);
  const next = row + delta;
  if (next < 0 || next >= grid.rows) return null;
  return cell + delta * grid.cols;
}

/**
 * The word's inclusive extent along `direction` from `from`, scanning to a block or a
 * grid edge each way (DESIGN §5).
 */
export function wordBounds(
  grid: Grid,
  direction: Direction,
  from: number,
): { start: number; end: number } {
  let start = from;
  for (;;) {
    const prev = lineNeighbor(grid, direction, start, -1);
    if (prev === null || isBlock(grid, prev)) break;
    start = prev;
  }
  let end = from;
  for (;;) {
    const next = lineNeighbor(grid, direction, end, +1);
    if (next === null || isBlock(grid, next)) break;
    end = next;
  }
  return { start, end };
}

/**
 * Single-cell advance, the seed's getNextCell (DESIGN §5). Fill-agnostic. With
 * `canEscapeWord` (default true) it skips blocks and may cross into the next word,
 * clamping at the grid edge. With it false the flag bites only at a word boundary:
 * forward stops at the word's last cell, backward at its first, and mid-word it is a
 * no-op. An out-of-range or empty-grid start clamps to the first playable cell.
 */
export function getNextCell(
  grid: Grid,
  direction: Direction,
  from: number,
  toward: Toward,
  canEscapeWord = true,
): number {
  if (cellCount(grid) === 0) return firstPlayable(grid);
  if (!inRange(grid, from)) return firstPlayable(grid);

  const stride = strideOf(grid, direction);

  if (!canEscapeWord) {
    const { start, end } = wordBounds(grid, direction, from);
    if (toward === "forward") return from < end ? from + stride : from;
    return from > start ? from - stride : from;
  }

  const step = toward === "forward" ? stride : -stride;
  let cell = from + step;
  while (inRange(grid, cell) && isBlock(grid, cell)) cell += step;
  if (!inRange(grid, cell)) return from; // ran off the grid: clamp, stay put
  return cell;
}

interface Clue {
  readonly start: number;
  readonly cells: readonly number[];
}

/**
 * The clues along `direction`: maximal runs of playable cells (singletons included),
 * ordered by start index. Iterating cell indices ascending yields the starts in order,
 * which is the crossword clue order for both axes.
 */
function clues(grid: Grid, direction: Direction): Clue[] {
  const list: Clue[] = [];
  const n = cellCount(grid);
  for (let cell = 0; cell < n; cell += 1) {
    if (isBlock(grid, cell)) continue;
    const prev = lineNeighbor(grid, direction, cell, -1);
    const startsHere = prev === null || isBlock(grid, prev);
    if (!startsHere) continue;
    const cells: number[] = [cell];
    let scan = cell;
    for (;;) {
      const next = lineNeighbor(grid, direction, scan, +1);
      if (next === null || isBlock(grid, next)) break;
      cells.push(next);
      scan = next;
    }
    list.push({ start: cell, cells });
  }
  return list;
}

interface CycleClue extends Clue {
  readonly direction: Direction;
}

/**
 * The Tab cycle: every across clue in clue order, then every down clue in clue order,
 * traversed circularly (owner decision 2026-07-10). Each entry carries its axis so a
 * landing can report the direction it lands in.
 */
function tabCycle(grid: Grid): CycleClue[] {
  const across = clues(grid, "across").map((clue) => ({
    ...clue,
    direction: "across" as const,
  }));
  const down = clues(grid, "down").map((clue) => ({
    ...clue,
    direction: "down" as const,
  }));
  return [...across, ...down];
}

/**
 * Tab (`forward`) and Shift+Tab (`backward`): traverse the Tab cycle, every across clue
 * in clue order then every down clue in clue order, circular. Scan the cycle starting
 * after the current clue and land on the first clue with an empty cell, at that clue's
 * first empty cell scanned from its start; the returned `direction` is the landing
 * clue's axis, so Tab skips full clues, crosses from across into down, and wraps back
 * around. The current clue re-enters candidacy only after a full cycle. With nothing
 * empty anywhere, Tab still moves to the adjacent clue with no skipping: its first cell
 * on Tab, its last on Shift+Tab, axis crossing included. With `skipFinishedClues` off
 * (owner ruling 2026-12-19) nothing is skipped: Tab always takes the adjacent clue,
 * landing on its first empty cell, or on its first cell (last on Shift+Tab) when it is
 * full. An out-of-range, block, or empty-grid `from` clamps to the grid's first playable
 * cell with `direction` unchanged. Owner decision 2026-07-10 supersedes audit Verdict 1's
 * same-axis no-cross wrap (DESIGN §5; the exact cases are the next-word / previous-word /
 * full-word-asymmetry / skip-finished-clues vectors). Only `skipFinishedClues` of `prefs`
 * steers Tab.
 */
export function tabTarget(
  grid: Grid,
  direction: Direction,
  from: number,
  toward: Toward,
  filled: ReadonlySet<number>,
  prefs: NavigationPrefs = DEFAULT_NAVIGATION_PREFS,
): { cell: number; direction: Direction } {
  if (cellCount(grid) === 0 || !inRange(grid, from) || isBlock(grid, from))
    return { cell: firstPlayable(grid), direction };

  const cycle = tabCycle(grid);
  const n = cycle.length;
  const { start } = wordBounds(grid, direction, from);
  const current = cycle.findIndex(
    (clue) => clue.direction === direction && clue.start === start,
  );
  if (current === -1) return { cell: firstPlayable(grid), direction };

  const step = toward === "forward" ? 1 : -1;
  // Scan the cycle after the current clue for the first clue with an empty cell. The
  // current clue re-enters candidacy only after a full cycle (i === n). With
  // skipFinishedClues off the scan stops at the adjacent clue.
  const reach = prefs.skipFinishedClues ? n : 1;
  for (let i = 1; i <= reach; i += 1) {
    const clue = cycle[(((current + step * i) % n) + n) % n];
    if (clue === undefined) continue;
    for (const cell of clue.cells)
      if (!filled.has(cell)) return { cell, direction: clue.direction };
  }

  // Nothing empty anywhere (or, skip off, the adjacent clue is full): move to the
  // adjacent clue so navigation stays live after completion. Tab lands on its first
  // cell, Shift+Tab on its last.
  const adjacent = cycle[(((current + step) % n) + n) % n];
  if (adjacent === undefined) return { cell: firstPlayable(grid), direction };
  const cells = adjacent.cells;
  const fallback = toward === "forward" ? cells[0] : cells[cells.length - 1];
  return { cell: fallback ?? from, direction: adjacent.direction };
}

/**
 * What typing does when forward motion leaves no cell in the word: `first-blank` wraps to the
 * word's first empty cell (staying on the square just typed when the word is full); `next-clue` takes
 * the Tab forward landing, which may cross axes.
 */
export type EndOfWord = "first-blank" | "next-clue";

/**
 * What Space does: `clear-and-advance` clears the cell and steps one cell forward in the word
 * (the default); `switch-direction` toggles across/down on the same cell and writes nothing,
 * as the NYT player does (owner ruling 2026-12-15).
 */
export type SpaceBehavior = "clear-and-advance" | "switch-direction";

/**
 * The per-device navigation preferences, threaded into the ops as data (INV-9: the engine
 * reads no ambient config). Each client resolves its stored value and platform default and
 * passes the whole record (DESIGN §5).
 */
export interface NavigationPrefs {
  /** Typing into an empty cell advances to the next empty cell in the word (else the next cell). */
  readonly skipFilledInWord: boolean;
  readonly endOfWord: EndOfWord;
  /** Backspace on an empty word start moves to the previous clue's last cell (else no-op). */
  readonly backspaceIntoPreviousWord: boolean;
  readonly space: SpaceBehavior;
  /**
   * Tab, Shift+Tab, End of word: Next clue and the clue swipes skip clues whose squares are
   * all filled (else they take the adjacent clue, full or not). Filled, never correct: the
   * client does not know correctness (INV-6).
   */
  readonly skipFinishedClues: boolean;
}

/** The engine defaults, which the navigation vectors assume for any pref a case omits. */
export const DEFAULT_NAVIGATION_PREFS: NavigationPrefs = {
  skipFilledInWord: true,
  endOfWord: "first-blank",
  backspaceIntoPreviousWord: false,
  space: "clear-and-advance",
  skipFinishedClues: true,
};

/** A cursor landing: a cell and the axis it is selected on. */
export interface Landing {
  readonly cell: number;
  readonly direction: Direction;
}

/**
 * The cursor move after a letter is placed at `from`. `filled` is the board after that
 * keystroke (so `from` is filled); `hadLetter` says whether `from` held a letter before it.
 *
 * Owner ruling 2026-12-05 (match the NYT player): an overwrite on any cell but the word's last
 * steps exactly one cell forward in the word, whatever the prefs. Otherwise the prefs decide:
 * `skipFilledInWord` advances to the next empty cell in the word, without it to the next cell;
 * with no forward cell left the `endOfWord` rule applies. The returned axis changes only on a
 * `next-clue` landing (DESIGN §5; typing-advance, typing-overwrite, full-word-asymmetry vectors).
 */
export function typingAdvance(
  grid: Grid,
  direction: Direction,
  from: number,
  filled: ReadonlySet<number>,
  hadLetter: boolean,
  prefs: NavigationPrefs,
): Landing {
  const stride = strideOf(grid, direction);
  const { start, end } = wordBounds(grid, direction, from);

  // Overwrite: step one cell, no skip logic, unless this is the word's last cell.
  if (hadLetter && from < end) return { cell: from + stride, direction };

  // Advance within the word. Skip-on hunts the next blank; skip-off takes the very next cell.
  if (prefs.skipFilledInWord) {
    for (let cell = from + stride; cell <= end; cell += stride)
      if (!filled.has(cell)) return { cell, direction };
  } else if (from < end) {
    return { cell: from + stride, direction };
  }

  // No forward cell left in the word: the end-of-word rule.
  if (prefs.endOfWord === "next-clue")
    return tabTarget(grid, direction, from, "forward", filled, prefs);
  for (let cell = start; cell <= end; cell += stride)
    if (!filled.has(cell)) return { cell, direction };
  return { cell: from, direction }; // the word is full: no move (NYT), stay on the square just typed
}

/**
 * The cursor move on Backspace. The landing is the only cell Backspace may clear; the client
 * clears it only if it holds a letter. A non-empty `from` stays (clears in place). An empty
 * `from` that is not its word's first cell steps back one cell within the word. An empty word
 * start does nothing unless `backspaceIntoPreviousWord` is on, which moves to the last cell of
 * the previous clue in the Tab cycle (across clues, then down clues, circular), full or not,
 * taking that clue's axis. Never a grid-order step across a block or a row wrap (owner ruling
 * 2026-12-05; DESIGN §5; backspace-step-back, backspace-previous-word vectors). An
 * out-of-range, block, or empty-grid `from` clamps to the first playable cell like Tab.
 */
export function backspaceTarget(
  grid: Grid,
  direction: Direction,
  from: number,
  filled: ReadonlySet<number>,
  prefs: NavigationPrefs,
): Landing {
  if (cellCount(grid) === 0 || !inRange(grid, from) || isBlock(grid, from))
    return { cell: firstPlayable(grid), direction };
  if (filled.has(from)) return { cell: from, direction };

  const { start } = wordBounds(grid, direction, from);
  if (from > start)
    return { cell: from - strideOf(grid, direction), direction };
  if (!prefs.backspaceIntoPreviousWord) return { cell: from, direction };

  const cycle = tabCycle(grid);
  const current = cycle.findIndex(
    (clue) => clue.direction === direction && clue.start === start,
  );
  if (current === -1) return { cell: from, direction };
  const previous = cycle[(current - 1 + cycle.length) % cycle.length];
  const last = previous?.cells[previous.cells.length - 1];
  if (previous === undefined || last === undefined)
    return { cell: from, direction };
  return { cell: last, direction: previous.direction };
}

/** Space's effect: the cursor landing, and whether Space clears `from`. */
export interface SpaceLanding extends Landing {
  /** Space clears `from`; the client sends the clear only if `from` holds a letter. */
  readonly clear: boolean;
}

/**
 * The cursor move on Space. `clear-and-advance` (the default) clears `from` and steps one cell
 * forward within the word, no filled-skip, clamping at the word's last cell (decision 2.1d-5).
 * `switch-direction` toggles the axis on the same cell and clears nothing (owner ruling
 * 2026-12-15, NYT). The toggle runs whatever the crossing run's length, as a click on the
 * current cell and a cross-axis arrow do (DESIGN §5; space-clear-advance, space-switch-direction
 * vectors). Fill-agnostic either way.
 */
export function spaceTarget(
  grid: Grid,
  direction: Direction,
  from: number,
  prefs: NavigationPrefs,
): SpaceLanding {
  if (prefs.space === "switch-direction")
    return {
      cell: from,
      direction: direction === "across" ? "down" : "across",
      clear: false,
    };
  return {
    cell: getNextCell(grid, direction, from, "forward", false),
    direction,
    clear: true,
  };
}
