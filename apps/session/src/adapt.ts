// The adapter ring (DESIGN.md §4, engine README "type ownership"): the session service
// is the one place the wire world (packages/protocol) and the domain world
// (packages/engine) meet. The engine imports nothing and owns its own types, so here we
// translate a decoded wire command into an engine Command and an engine board back into
// the PROTOCOL.md §4 board payload. The board is assembled only from board state and
// ClientPuzzle geometry (rows, cols, blocks); the solution never enters this file, so no
// outbound frame can carry it (INV-6).

import type {
  BoardState,
  Command,
  PlaceLetter,
  ClearCell,
  CheckVote,
  CheckVoteCast,
  CheckVoteClosed,
  CheckVoteOpened,
  PuzzleChecked,
} from "@crossy/engine";
import { readHandText } from "@crossy/hand";
import type { HandRefusal } from "@crossy/hand";
import type {
  Board,
  Cell,
  CellSetMessage,
  CheckVoteCastEvent,
  CheckVoteClosedEvent,
  CheckVoteOpenedEvent,
  CheckVoteView,
  ClearCellMessage,
  Cursor,
  Participant,
  PlaceLetterMessage,
  PuzzleCheckedEvent,
  RoomPlayback,
  Stats,
} from "@crossy/protocol";
import type { CellSet } from "@crossy/engine";
import type { StoredCell } from "./writer";

/** A black square or a never-written cell (PROTOCOL.md §4). */
const EMPTY_CELL: Cell = { v: null, by: null };

/**
 * A letter with a hand every reader can draw, or without one (PROTOCOL.md §5; D54). This is where a
 * hand is read: the engine carries the text and never looks. One that does not read is left out and
 * `refused` says why; the letter is never refused for it.
 */
export function withReadableHand(letter: PlaceLetterMessage): {
  readonly letter: PlaceLetterMessage;
  readonly refused?: HandRefusal;
} {
  if (letter.hand === undefined) return { letter };
  const read = readHandText(letter.hand);
  if (!("refused" in read)) return { letter };
  const typed: PlaceLetterMessage & { hand?: string } = { ...letter };
  delete typed.hand;
  return { letter: typed, refused: read.refused };
}

/**
 * A board with no hand of anybody in `gone`, every letter left as it is (DESIGN.md §8; D54). The same
 * object when there was none.
 */
export function withoutHands(
  state: BoardState,
  gone: ReadonlySet<string>,
): BoardState {
  const theirs = [...state.cells].filter(
    ([, { by, h }]) => h !== undefined && by !== null && gone.has(by),
  );
  if (theirs.length === 0) return state;
  const cells = new Map(state.cells);
  for (const [at, { v, by, p }] of theirs)
    cells.set(at, { v, by, ...(p === true ? { p } : {}) });
  return { ...state, cells };
}

/** Translate a decoded wire mutation into an engine Command, stamping server identity and clock. */
export function toEngineCommand(
  message: PlaceLetterMessage | ClearCellMessage,
  by: string,
  at: string,
): Command {
  if (message.type === "placeLetter") {
    const command: PlaceLetter = {
      type: "placeLetter",
      commandId: message.commandId,
      cell: message.cell,
      value: message.value,
      by,
      at,
    };
    return {
      ...command,
      // The codec reads `false` as absent, so only a pencil write carries the key (D33).
      ...(message.pencil === true ? { pencil: true } : {}),
      ...(message.hand === undefined ? {} : { hand: message.hand }),
    };
  }
  const command: ClearCell = {
    type: "clearCell",
    commandId: message.commandId,
    cell: message.cell,
    by,
    at,
  };
  return command;
}

/**
 * Whether the board is full and wrong, read once a letter has been taken. The engine compares a full board
 * with the solution at every letter and ends the game when it is right (PROTOCOL.md §10), so one that is full
 * and still goes on has just failed.
 */
export const isFullButWrong = ({
  status,
  filledCount,
  grid,
}: BoardState): boolean =>
  status === "ongoing" &&
  filledCount === grid.cols * grid.rows - grid.blocks.size;

/**
 * An engine `cellSet` event and the wire `cellSet` frame share a shape; copy it across
 * explicitly. `firstFillAt` is threaded in by the actor only for the single cellSet that
 * establishes the first fill (PROTOCOL.md §6), so an already-connected client starts the
 * shared timer on the delta; every other cellSet omits it. `fullButWrong` is the actor's too: what
 * the board is once the letter is on it.
 */
export function cellSetToWire(
  event: CellSet,
  firstFillAt?: string,
  fullButWrong = false,
): CellSetMessage {
  const frame: CellSetMessage = {
    type: "cellSet",
    seq: event.seq,
    cell: event.cell,
    value: event.value,
    by: event.by,
    commandId: event.commandId,
    at: event.at,
    // Present only on a pencil write (PROTOCOL.md §6; D33); ink and clears omit it.
    ...(event.pencil === true ? { pencil: true as const } : {}),
    // Present only on a handwritten letter (D54).
    ...(event.hand === undefined ? {} : { hand: event.hand }),
    ...(fullButWrong && { fullButWrong: true as const }),
  };
  return firstFillAt === undefined ? frame : { ...frame, firstFillAt };
}

/**
 * An engine `puzzleChecked` event to the wire frame (PROTOCOL.md §6, §10; D32). The adapter stamps
 * `at` from the server clock, like `gameCompleted`'s, and carries `by` (the proposer the engine
 * supplies): the check is now a fully attributed room act (D32 overturns D27's wire neutrality).
 */
export function puzzleCheckedToWire(
  event: PuzzleChecked,
  at: string,
): PuzzleCheckedEvent {
  const frame: PuzzleCheckedEvent = {
    type: "puzzleChecked",
    seq: event.seq,
    wrongCells: [...event.wrongCells],
    checkCount: event.checkCount,
    commandId: event.commandId,
    at,
  };
  // The vote path always supplies `by`; the field stays optional on the wire (additive, §14).
  return event.by === undefined ? frame : { ...frame, by: event.by };
}

/** The strict majority the wire carries (PROTOCOL.md §10): floor(E / 2) + 1. */
function neededFor(electorate: readonly string[]): number {
  return Math.floor(electorate.length / 2) + 1;
}

/**
 * The open check vote to the §4 board object (PROTOCOL.md §4, §10; D32). `needed` derives from the
 * frozen electorate and `expiresAt` is the session-owned absolute timeout (the engine models
 * neither, INV-9); the ballot arrays are copied so the wire view never aliases actor state. The
 * proposal's `commandId` stays server-side (it is not a §4 field).
 */
export function checkVoteToWire(
  vote: CheckVote,
  expiresAt: string,
): CheckVoteView {
  return {
    openedSeq: vote.openedSeq,
    by: vote.by,
    electorate: [...vote.electorate],
    approvals: [...vote.approvals],
    rejections: [...vote.rejections],
    needed: neededFor(vote.electorate),
    expiresAt,
  };
}

/**
 * An engine `checkVoteOpened` event to the wire frame (PROTOCOL.md §6, §10; D32). The adapter
 * stamps `at` and `expiresAt` (the session owns the wall clock, INV-9); every other field is the
 * engine's.
 */
export function checkVoteOpenedToWire(
  event: CheckVoteOpened,
  at: string,
  expiresAt: string,
): CheckVoteOpenedEvent {
  return {
    type: "checkVoteOpened",
    seq: event.seq,
    by: event.by,
    electorate: [...event.electorate],
    needed: event.needed,
    expiresAt,
    commandId: event.commandId,
    at,
  };
}

/** An engine `checkVoteCast` event to the wire frame (PROTOCOL.md §6, §10; D32). `at` is stamped. */
export function checkVoteCastToWire(
  event: CheckVoteCast,
  at: string,
): CheckVoteCastEvent {
  return {
    type: "checkVoteCast",
    seq: event.seq,
    voteSeq: event.voteSeq,
    by: event.by,
    approve: event.approve,
    commandId: event.commandId,
    at,
  };
}

/**
 * An engine `checkVoteClosed` event to the wire frame (PROTOCOL.md §6, §10; D32). `at` is stamped;
 * `reason` rides only a non-passing close (the engine leaves it absent on a pass).
 */
export function checkVoteClosedToWire(
  event: CheckVoteClosed,
  at: string,
): CheckVoteClosedEvent {
  const frame: CheckVoteClosedEvent = {
    type: "checkVoteClosed",
    seq: event.seq,
    voteSeq: event.voteSeq,
    outcome: event.outcome,
    at,
  };
  return event.reason === undefined
    ? frame
    : { ...frame, reason: event.reason };
}

/**
 * The standing room-check marks, ascending (PROTOCOL.md §4, §6): the engine's set ordered for
 * the wire board and the persisted snapshot, so both carry one normative shape.
 */
export function checkedWrongAscending(state: BoardState): number[] {
  return [...state.checkedWrong].sort((a, b) => a - b);
}

/** Inputs the board payload needs beyond the engine board state. */
export interface BoardExtras {
  readonly participants: readonly Participant[];
  /** Current cursors of connected users (PROTOCOL.md §9); ephemeral, never from the solution. */
  readonly cursors: readonly Cursor[];
  readonly completedAt: string | null;
  readonly abandonedAt: string | null;
  readonly stats: Stats | null;
  readonly recentCommandIds: readonly string[];
  /**
   * The open check vote as the §4 object, or `null` when none (PROTOCOL.md §4, §10; D32). The actor
   * builds it from its engine `checkVote` plus the session-owned `expiresAt`; it rides every
   * snapshot so a reconnecting client heals a mid-vote with no delta replay.
   */
  readonly checkVote: CheckVoteView | null;
  /**
   * The room's playback (PROTOCOL.md §4, §9a): `null` until the first accepted press and in
   * every status but `completed`. In actor memory only; it rides every snapshot so a `welcome`
   * or `sync` resets a client's playback ordering.
   */
  readonly playback: RoomPlayback | null;
}

/**
 * The full per-cell array for PROTOCOL.md §4: length `rows * cols`, black squares and never-written cells `{v:null, by:null}`, a written cell
 * its last `{v, by}`, plus `p: true` when pencilled (D33) and `h` when handwritten (D54). The
 * persisted board is made from it (`storedCells`), so a rehydrated snapshot is byte-for-byte the
 * board that was flushed (INV-5). Solution data is structurally absent: nothing here reads it
 * (INV-6).
 */
export function boardCells(state: BoardState): Cell[] {
  const total = state.grid.rows * state.grid.cols;
  const cells: Cell[] = new Array<Cell>(total);
  for (let i = 0; i < total; i++) {
    if (state.grid.blocks.has(i)) {
      cells[i] = EMPTY_CELL;
      continue;
    }
    const written = state.cells.get(i);
    if (written === undefined) {
      cells[i] = EMPTY_CELL;
    } else {
      // `p` rides only a pencilled letter and `h` only a handwritten one (PROTOCOL.md §4; D33,
      // D54), so a board with neither keeps its one shape.
      cells[i] = {
        v: written.v,
        by: written.by,
        ...(written.p === true ? { p: true as const } : {}),
        ...(written.h === undefined ? {} : { h: written.h }),
      };
    }
  }
  return cells;
}

/**
 * The same cells as `game_state.board` keeps them: for a hand, only the `seq` it was written at, by which
 * it is found again in `cell_hands` (D54). `handSeqs` has one for every cell with a hand.
 */
export function storedCells(
  state: BoardState,
  handSeqs: ReadonlyMap<number, number>,
): StoredCell[] {
  return boardCells(state).map(({ h, ...cell }, at) =>
    h === undefined ? cell : { ...cell, handSeq: handSeqs.get(at)! },
  );
}

/**
 * Build the PROTOCOL.md §4 board payload from engine board state plus presence and
 * timing extras.
 */
export function buildBoard(state: BoardState, extras: BoardExtras): Board {
  return {
    cells: boardCells(state),
    // The standing marks and the permanent count ride every snapshot, so reconnect and
    // resync heal the check state with no delta replay (PROTOCOL.md §4, §10).
    checkedWrongCells: checkedWrongAscending(state),
    checkCount: state.checkCount,
    // The open vote (or null) rides every snapshot too, so a client reconnecting mid-vote heals
    // the whole vote from the snapshot alone (PROTOCOL.md §4, §10; D32).
    checkVote: extras.checkVote,
    seq: state.seq,
    status: state.status,
    firstFillAt: state.firstFillAt,
    completedAt: extras.completedAt,
    abandonedAt: extras.abandonedAt,
    participants: extras.participants,
    // Presence is ephemeral (never sequenced, never persisted), but the snapshot still carries
    // the current view so a fresh or resyncing client sees who is where (PROTOCOL.md §9).
    cursors: extras.cursors,
    recentCommandIds: extras.recentCommandIds,
    stats: extras.stats,
    playback: extras.playback,
  };
}
