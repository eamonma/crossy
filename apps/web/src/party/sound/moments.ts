// The moments the party TV sounds, and how each is read from the room. Pure.
//
// One rule is settled here and nowhere else: a moment carries only what the screen shows. A letter
// is "placed", never "right"; a word is "filled", never "solved"; a check mark is a square the
// screen marks, never a verdict sound adds. No moment carries a letter's value, and nothing here
// reads one, so the speaker can never become an answer key. The finish carries the notes that are read from
// the black squares (packages/finish-sound): those are on the screen from the start, and the notes are
// read only once the screen shows the finish, so that holds for them too.
import { readNotes } from "@crossy/finish-sound";
import type { Grid, Note } from "@crossy/finish-sound";
import { COALESCE_MS, RECONNECT_MS } from "../../crosstopher/joinBlink";
import type { Puzzle } from "../../domain/types";
import type { GameStore } from "../../store/gameStore";
import { blinksOnJoin } from "../tv/beats";
import type { TvPhase } from "../tv/phase";

/** Where a square sits across the board, -1 at the left edge to 1 at the right. */
export type Across = number;

export type Moment =
  /** Someone the strip now shows came in. `order` is their place in the room, 0 to 7; `blink`
   * is true when the mark blinks at them on screen. */
  | { k: "arrive"; order: number; blink: boolean }
  /** Someone the strip showed has gone. */
  | { k: "leave"; order: number }
  /** A letter landed or was erased. `i` counts the letters this TV has seen; `over` is a letter
   * written over someone else's; `words` is how many words it filled (every square holding a
   * letter, right or wrong); `first` is the room's first letter. */
  | {
      k: "key";
      i: number;
      x: Across;
      erase: boolean;
      over: boolean;
      words: number;
      first: boolean;
    }
  | { k: "voteOpen" }
  /** A ballot cast; `n` counts the ballots so far, the proposal's own included. */
  | { k: "ballot"; n: number }
  | { k: "votePass" }
  /** A square the check marks on screen; `n` is its place in the run of marks. */
  | { k: "mark"; x: Across; n: number }
  /** The room finished, seen live. `notes` is what its puzzle's black squares play. */
  | { k: "finish"; notes: readonly Note[] };

export type MomentKind = Moment["k"];

// ---- Reading the room ---------------------------------------------------------------------

/** The most check marks one check knocks: past this a run of knocks is a drum roll. */
export const MAX_MARKS = 10;
/** The first mark knocks this long after the vote passes, the next ones this far apart. */
const MARK_LEAD = 0.16;
const MARK_STEP = 0.1;
/** Arrivals past the eighth sit where the eighth does. */
const LAST_SEAT = 7;

/** Where a square sits across the board, -1 at the left to 1 at the right. */
export function across(cell: number, cols: number): Across {
  return cols <= 1 ? 0 : ((cell % cols) / (cols - 1)) * 2 - 1;
}

/** How many of `words` (each a list of squares) a new letter at `cell` fills: every square then
 * holds a letter, right or wrong. */
export function wordsFilled(
  words: readonly (readonly number[])[],
  cell: number,
  before: ReadonlySet<number>,
): number {
  let n = 0;
  for (const w of words)
    if (w.includes(cell) && w.every((c) => c === cell || before.has(c))) n += 1;
  return n;
}

/** The sound a turn of the TV's phase makes, if any: only the finish. A stall and the letter that
 * ends it are seen, never heard: the lights go down and Crosstopher wakes in silence, because a
 * tone there jarred the room. */
export function phaseMoment(
  before: TvPhase,
  after: TvPhase,
  puzzle: Grid,
): Moment | null {
  if (after === before) return null;
  if (after === "finish") return { k: "finish", notes: readNotes(puzzle) };
  return null;
}

export interface WatchOptions {
  /** Now, in ms on a steady clock. */
  now: () => number;
  /** The phase the TV last drew. */
  phase: () => TvPhase;
  /** Reduce Motion: the mark's eyes stay still. */
  reduced: () => boolean;
}

export interface RoomWatch {
  /** The TV drew a new phase. */
  phaseChanged(before: TvPhase, after: TvPhase): void;
  stop(): void;
}

/**
 * Read a room's store for the moments the TV shows, and hand each to `emit` as it happens, with
 * a delay in seconds for the ones the screen staggers (a check's marks). Only live notices count:
 * a snapshot (the room this TV opened on, a resync) is a state found, never a moment heard.
 */
export function watchRoom(
  store: GameStore,
  puzzle: Pick<
    Puzzle,
    "cols" | "rows" | "blocks" | "acrossClues" | "downClues"
  >,
  o: WatchOptions,
  emit: (m: Moment, delay: number) => void,
): RoomWatch {
  const words = [...puzzle.acrossClues, ...puzzle.downClues].map(
    (c) => c.cells,
  );
  const wordsOf = new Map<number, (readonly number[])[]>();
  for (const w of words)
    for (const c of w) wordsOf.set(c, [...(wordsOf.get(c) ?? []), w]);

  // Letters: who wrote each square, as this TV has heard it.
  let letters = 0;
  const writer = new Map<number, string>();
  const offFill = store.subscribeLiveFill((f) => {
    const by = store.writerOf(f.cell);
    const was = writer.get(f.cell) ?? null;
    if (f.filled && by !== null) writer.set(f.cell, by);
    else writer.delete(f.cell);
    const fresh = f.filled && !f.before.has(f.cell);
    emit(
      {
        k: "key",
        i: letters++,
        x: across(f.cell, puzzle.cols),
        erase: !f.filled,
        over:
          f.filled &&
          f.before.has(f.cell) &&
          was !== null &&
          by !== null &&
          was !== by,
        words: fresh
          ? wordsFilled(wordsOf.get(f.cell) ?? [], f.cell, f.before)
          : 0,
        first: f.filled && f.before.size === 0,
      },
      0,
    );
  });
  // The board this TV opened on: its writers, so a letter written over one is heard as such.
  for (let cell = 0; cell < puzzle.cols * puzzle.rows; cell += 1) {
    const by = store.writerOf(cell);
    if (by !== null) writer.set(cell, by);
  }

  // People: an arrival the strip shows, and the mark's blink with it.
  const dropped = new Map<string, number>();
  let lastJoin: number | null = null;
  const seat = (userId: string): number | null => {
    const here = store.participants.filter(
      (p) => p.userId !== store.selfUserId && p.role !== "spectator",
    );
    const i = here.findIndex((p) => p.userId === userId);
    return i === -1 ? null : Math.min(i, LAST_SEAT);
  };
  const offPresence = store.subscribePresence((p) => {
    if (p.userId === store.selfUserId) return;
    const at = o.now();
    const order = seat(p.userId);
    if (p.kind === "disconnected") {
      dropped.set(p.userId, at);
      if (order !== null) emit({ k: "leave", order }, 0);
      return;
    }
    const drop = dropped.get(p.userId);
    dropped.delete(p.userId);
    if (order === null) return;
    if (drop !== undefined && at - drop < RECONNECT_MS) return;
    const near = lastJoin !== null && at - lastJoin < COALESCE_MS;
    lastJoin = at;
    const blink = !near && !o.reduced() && blinksOnJoin(o.phase());
    emit({ k: "arrive", order, blink }, 0);
  });

  // The vote: its call, each ballot, a pass, and the marks the check leaves.
  let vote = store.checkVote;
  let marks = store.checkedWrongCells;
  const offVersion = store.subscribe(() => {
    const next = store.checkVote;
    if (next !== vote) {
      if (next !== null && (vote === null || vote.openedSeq !== next.openedSeq))
        emit({ k: "voteOpen" }, 0);
      else if (next !== null && vote !== null) {
        const was = vote.approvals.length + vote.rejections.length;
        const now = next.approvals.length + next.rejections.length;
        for (let n = was + 1; n <= now; n += 1) emit({ k: "ballot", n }, 0);
      }
      vote = next;
    }
    const shown = store.checkedWrongCells;
    if (shown !== marks) {
      const fresh = [...shown]
        .filter((c) => !marks.has(c))
        .sort((a, b) => a - b)
        .slice(0, MAX_MARKS);
      marks = shown;
      fresh.forEach((cell, n) =>
        emit(
          { k: "mark", x: across(cell, puzzle.cols), n },
          Math.round((MARK_LEAD + n * MARK_STEP) * 1000) / 1000,
        ),
      );
    }
  });
  const offClosed = store.subscribeVoteClosed((c) => {
    if (c.outcome === "passed") emit({ k: "votePass" }, 0);
  });

  let live = true;
  return {
    phaseChanged(before, after) {
      if (!live) return;
      const m = phaseMoment(before, after, puzzle);
      if (m !== null) emit(m, 0);
    },
    stop() {
      live = false;
      offFill();
      offPresence();
      offVersion();
      offClosed();
    },
  };
}
