// Hydration (DESIGN.md §6): the first connection for a game loads `games` (the puzzle
// snapshot) plus `game_state` (the board snapshot and last_seq) and constructs the
// actor's starting state. `cell_events` is not read here (DESIGN.md §6). This is the
// adapter seam the engine README describes: the wire/db world is translated into the
// engine's own domain types (BoardState, a solution map), and the solution stays
// server-side for the comparator, never on any outbound frame (INV-6).

import type { BoardState, Cell, CheckVote, Grid } from "@crossy/engine";
import type {
  Clues,
  EitherStrings,
  PuzzleWords,
  SolutionMap,
  Stats,
} from "@crossy/protocol";
import { serverPuzzleToSolution } from "@crossy/protocol";
import type { RecordedCounts } from "./reactions/recorder";
import type { PersistedCheckVote, SavedRow } from "./writer";

/** The engine's comparator input: cell index to its full solution string, and the squares that are right in
 * other ways as well. */
export type EngineSolution = SolutionMap;

/** One cell as stored in `game_state.board` (PROTOCOL.md §4 shape). */
export interface RawCell {
  readonly v: string | null;
  readonly by: string | null;
  /** `true` on a pencilled letter (D33). Absent on every board flushed before pencil, read as ink. */
  readonly p?: boolean;
  /** Where a handwritten letter's hand is: the `seq` of its write (writer.ts `StoredCell`; D54). */
  readonly handSeq?: number;
}

/** The server-only puzzle model denormalized into `games.puzzle_snapshot` (DESIGN.md §9). */
export interface PuzzleSnapshot {
  readonly rows: number;
  readonly cols: number;
  readonly blocks: readonly number[];
  /** Per-cell full solution; `null` at a black square or unsolved cell. Server-only (INV-6). */
  readonly solution: readonly (string | null)[];
  /** The squares that are right in other ways as well (PROTOCOL.md §10). Server-only (INV-6). */
  readonly either?: readonly EitherStrings[];
  /**
   * The clues, of which the session reads only each clue's number, as the puzzle's words for the
   * playback step (PROTOCOL.md §9a). Every stored snapshot is a whole puzzle and has them; a
   * snapshot without them reads as no words, so every shown word is dropped.
   */
  readonly clues?: Clues;
}

/**
 * The stored board jsonb, in either of its two generations: the current object shape
 * (writer.ts BoardSnapshot: cells plus the room-check marks and count, D27) or the
 * pre-check bare cell array a legacy row still holds. The reader accepts both
 * (expand/contract, DESIGN.md §9): a legacy board hydrates with no standing marks and
 * a zero count, which is exactly the state it was flushed in.
 */
export type StoredBoard =
  | readonly RawCell[]
  | {
      readonly cells: readonly RawCell[];
      readonly checkedWrongCells?: readonly number[];
      readonly checkCount?: number;
      /** The open vote (D32), or null/absent when none. Absent on a pre-vote row (expand/contract). */
      readonly checkVote?: PersistedCheckVote | null;
      /** Who saved it (writer.ts `Writer`). Absent on a row from before writers left their id. */
      readonly savedBy?: string;
    };

/** The `game_state` row (DESIGN.md §9). Absent for a game no one has played yet. */
export interface GameStateRow {
  readonly status: "ongoing" | "completed" | "abandoned";
  readonly board: StoredBoard;
  readonly lastSeq: number;
  readonly firstFillAt: string | null;
  readonly completedAt: string | null;
  readonly abandonedAt: string | null;
  readonly stats: Record<string, unknown> | null;
  readonly recentCommandIds: readonly string[];
}

/** Everything the actor needs to start serving a game. */
export interface HydratedGame {
  readonly boardState: BoardState;
  /** The `seq` that each handwritten cell of `boardState` was written at (D54). */
  readonly handSeqs: ReadonlyMap<number, number>;
  readonly solution: EngineSolution;
  readonly completedAt: string | null;
  readonly abandonedAt: string | null;
  readonly recentCommandIds: readonly string[];
  /**
   * The session-owned absolute timeout of the hydrated open vote, or null when no vote is open
   * (PROTOCOL.md §10; D32). The engine `boardState.checkVote` models no clock (INV-9), so the actor
   * carries `expiresAt` beside it: on hydrate it re-arms the timer for the remaining time, or closes
   * the vote EXPIRED when the deadline already passed (the crash-rehydrate close).
   */
  readonly checkVoteExpiresAt: string | null;
  /**
   * The room's display name (`games.name`, nullable). Carried so the completion Live Activity alert
   * body can name the room without a second read on the hot path (PROTOCOL.md 12a). Display content
   * only, never solution-bearing (INV-6).
   */
  readonly roomName: string | null;
  /**
   * The persisted completion stats, non-null only for a completed game (PROTOCOL.md §4).
   * Carried through so a rehydrated terminal actor serves the same snapshot it flushed
   * (INV-5): the stats were computed once, inside the terminal flush transaction, and
   * must survive passivation like every other snapshot fact.
   */
  readonly stats: Stats | null;
  /**
   * The puzzle's words, each direction's clue numbers ascending: the playback step's context
   * (PROTOCOL.md §9a). Numbers only, never clue text or letters (INV-6).
   */
  readonly words: PuzzleWords;
  /**
   * The reaction records the game already holds (PROTOCOL.md §9, D34), so the recorder's caps
   * count the game's whole life across passivation. Absent reads as none.
   */
  readonly reactionsRecorded?: RecordedCounts;
  /**
   * The room's invite code (`games.invite_code`), which the screen options carry while the join
   * code is on (PROTOCOL.md §9b). The registry adds it from the game row; absent in tests that
   * build an actor without one.
   */
  readonly inviteCode?: string;
}

/** Each direction's clue numbers, ascending and once each (PROTOCOL.md §9a). */
function wordsOf(clues: Clues | undefined): PuzzleWords {
  const numbers = (list: Clues["across"] | undefined): number[] =>
    [...new Set((list ?? []).map((c) => c.number))].sort((a, b) => a - b);
  return { across: numbers(clues?.across), down: numbers(clues?.down) };
}

/** Narrow a stored board to its legacy bare-array generation (pre-check rows, D27). */
function isLegacyBoard(board: StoredBoard): board is readonly RawCell[] {
  return Array.isArray(board);
}

/** Which save a stored row is from, for the writer that goes on from it (INV-7). */
export function savedRowOf(state: GameStateRow | null): SavedRow | null {
  if (state === null) return null;
  const { board, lastSeq } = state;
  const savedBy = isLegacyBoard(board) ? undefined : board.savedBy;
  return { lastSeq, savedBy: savedBy ?? null };
}

/** The `seq`s of the hands on a stored board, to be read before it is hydrated (D54). */
export function handSeqsOf(board: StoredBoard | undefined): number[] {
  if (board === undefined) return [];
  const cells = isLegacyBoard(board) ? board : board.cells;
  return cells.flatMap(({ handSeq }) =>
    handSeq === undefined ? [] : [handSeq],
  );
}

/** Parse the puzzle snapshot into the engine grid and the comparator's solution map. */
function readPuzzle(snapshot: PuzzleSnapshot): {
  grid: Grid;
  solution: EngineSolution;
} {
  const grid: Grid = {
    cols: snapshot.cols,
    rows: snapshot.rows,
    blocks: new Set(snapshot.blocks),
  };
  // One extraction of the snapshot into a cell -> value map, shared with the API's Archive
  // read model (packages/protocol), so the live comparator and first-correct attribution
  // read one cell index space and cannot drift (INV-6-safe: server-side only, never outbound).
  const solution = serverPuzzleToSolution(snapshot);
  return { grid, solution };
}

/**
 * Build the actor's starting state from the puzzle snapshot and the optional game_state
 * row. With no game_state row the board is empty at seq 0 (a game no one has played).
 * A cell counts as written when it carries a writer (`by`), so a cleared cell
 * (`{v:null, by:"u"}`) is preserved distinct from a black or never-written cell
 * (`{v:null, by:null}`), per PROTOCOL.md §4. `hands` are the board's own, by `seq`; a letter whose hand
 * is not among them is in print (D54).
 */
export function hydrateGame(
  snapshot: PuzzleSnapshot,
  state: GameStateRow | null,
  roomName: string | null = null,
  reactionsRecorded?: RecordedCounts,
  hands: ReadonlyMap<number, string> = new Map(),
): HydratedGame {
  const { grid, solution } = readPuzzle(snapshot);

  // Split the stored board into its facts, tolerating the legacy bare-array shape
  // (StoredBoard): a legacy row carries no check state, which reads as none standing.
  const stored: StoredBoard = state?.board ?? [];
  const legacy = isLegacyBoard(stored);
  const storedCells = legacy ? stored : stored.cells;
  const storedChecked = legacy ? [] : (stored.checkedWrongCells ?? []);
  const storedCheckCount = legacy ? 0 : (stored.checkCount ?? 0);
  // The open vote (D32), null on a legacy or pre-vote row. Its `expiresAt` is session-owned, so it
  // rides HydratedGame separately; the engine `CheckVote` keeps only the pure fields (INV-9).
  const storedVote = legacy ? null : (stored.checkVote ?? null);
  const checkVote: CheckVote | null =
    storedVote === null
      ? null
      : {
          openedSeq: storedVote.openedSeq,
          by: storedVote.by,
          commandId: storedVote.commandId,
          electorate: [...storedVote.electorate],
          approvals: [...storedVote.approvals],
          rejections: [...storedVote.rejections],
        };

  const cells = new Map<number, Cell>();
  const handSeqs = new Map<number, number>();
  let filledCount = 0;
  storedCells.forEach((raw, cell) => {
    if (raw.by === null) return; // black square or never-written
    // Only `p: true` is pencil; an absent `p` (a pre-pencil board) or `false` is ink (D33).
    const hand = raw.handSeq === undefined ? undefined : hands.get(raw.handSeq);
    cells.set(cell, {
      v: raw.v,
      by: raw.by,
      ...(raw.p === true ? { p: true as const } : {}),
      ...(hand === undefined ? {} : { h: hand }),
    });
    if (hand !== undefined) handSeqs.set(cell, raw.handSeq!);
    if (raw.v !== null) filledCount += 1;
  });

  const boardState: BoardState = {
    grid,
    status: state?.status ?? "ongoing",
    seq: state?.lastSeq ?? 0,
    firstFillAt: state?.firstFillAt ?? null,
    cells,
    filledCount,
    // The standing marks and the permanent count survive passivation with the board
    // they describe (PROTOCOL.md §4, §10; D27).
    checkedWrong: new Set(storedChecked),
    checkCount: storedCheckCount,
    // The open vote survives passivation too (D32); null when none is open.
    checkVote,
  };

  // The single writer serialized this from a Stats at the terminal flush (INV-7), so the
  // cast mirrors the one on the write side (actor snapshotForFlush). The repo maps an
  // empty `{}` (an ongoing game's row) to null before it reaches here. A row flushed
  // before the room check landed (D27) predates stats.checkCount; backfill the zero it
  // means, so every served snapshot carries the full PROTOCOL.md §4 stats shape.
  const rawStats =
    (state?.stats as
      (Omit<Stats, "checkCount"> & { checkCount?: number }) | null) ?? null;
  const stats: Stats | null =
    rawStats === null
      ? null
      : { ...rawStats, checkCount: rawStats.checkCount ?? 0 };

  return {
    boardState,
    handSeqs,
    solution,
    completedAt: state?.completedAt ?? null,
    abandonedAt: state?.abandonedAt ?? null,
    recentCommandIds: state?.recentCommandIds ?? [],
    checkVoteExpiresAt: storedVote?.expiresAt ?? null,
    roomName,
    stats,
    words: wordsOf(snapshot.clues),
    ...(reactionsRecorded === undefined ? {} : { reactionsRecorded }),
  };
}
