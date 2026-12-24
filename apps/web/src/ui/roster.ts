// The solving-now roster: who is on which clue, derived from the store's participants
// and best-effort cursors (PROTOCOL.md section 9). Pure data in, pure data out; the
// SolvingNow component renders it and owns the collapse state. Self reads from the local
// selection (fresher than the store's echo of our own cursor); teammates read from the
// cursor map. A cursor on an axis with no word yields a null clue: the person still
// counts as solving, but no row can name their clue.
//
// Named roster.ts, not solvingNow.ts: SolvingNow.tsx lives beside it, and on a
// case-insensitive filesystem (any macOS clone) TypeScript resolves "./SolvingNow" to
// whichever file it finds first, breaking `pnpm typecheck` (TS1149). Module basenames
// here must differ in more than case.
import { initialOf } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import type { Direction } from "@crossy/engine";
import type { Cursor, Participant } from "@crossy/protocol";
import type { Clue } from "../domain/types";

export interface SolverEntry {
  userId: string;
  name: string;
  initial: string;
  /** The opaque avatar URL, or null (PROTOCOL.md §4). Null, loading, and errors render the initial. */
  avatarUrl: string | null;
  color: string;
  self: boolean;
  clue: Clue | null;
  /**
   * The raw cursor position (cell plus direction, PROTOCOL.md §4, §9), or null when this
   * person has no live cursor right now. Distinct from `clue`: a cursor on an axis with no
   * word still has a jump target (`at` non-null) even though `clue` reads null. Never set
   * for self (`self: true` always carries `at: null`): the roster's "Go to" action is a
   * teammate-only jump, the same rule RosterList.canJump pins on iOS.
   */
  at: { cell: number; direction: Direction } | null;
}

export interface ClueGroup {
  clue: Clue;
  people: readonly SolverEntry[];
}

export interface Roster {
  /** Connected hosts and solvers, self first, then store order. */
  solvers: readonly SolverEntry[];
  /** Display names of connected spectators (self excluded). */
  watching: readonly string[];
  /** Solvers with a resolvable clue, grouped by clue, by number then across before down. */
  groups: readonly ClueGroup[];
}

/** Past this many solvers the block groups rows by clue instead of one row per person. */
export const GROUP_PAST = 4;
/** Grouped mode shows at most this many clue rows before the tail line. */
export const GROUP_CAP = 5;

function clueAt(
  across: readonly Clue[],
  down: readonly Clue[],
  direction: Direction,
  cell: number,
): Clue | null {
  const list = direction === "across" ? across : down;
  return list.find((c) => c.cells.includes(cell)) ?? null;
}

export function buildRoster(opts: {
  participants: readonly Participant[];
  cursors: ReadonlyMap<string, Cursor>;
  selfUserId: string | null;
  /** The local cursor, or null when self is spectating (spectators have no cursor). */
  selfSelection: { cell: number; direction: Direction } | null;
  across: readonly Clue[];
  down: readonly Clue[];
}): Roster {
  const { participants, cursors, selfUserId, selfSelection, across, down } =
    opts;

  const solvers: SolverEntry[] = [];
  const watching: string[] = [];

  for (const p of participants) {
    if (!p.connected) continue;
    const self = p.userId === selfUserId;
    if (p.role === "spectator") {
      if (!self) watching.push(p.displayName);
      continue;
    }
    const at = self ? selfSelection : (cursors.get(p.userId) ?? null);
    const entry: SolverEntry = {
      userId: p.userId,
      name: self ? Copy.room.you : p.displayName,
      initial: initialOf(p.displayName),
      avatarUrl: p.avatarUrl,
      color: p.color,
      self,
      clue: at === null ? null : clueAt(across, down, at.direction, at.cell),
      // Self never carries a jump target: the roster's Go to is a teammate-only
      // action (RosterList.canJump's iOS twin never offers a self row either).
      at:
        self || at === null ? null : { cell: at.cell, direction: at.direction },
    };
    if (self) solvers.unshift(entry);
    else solvers.push(entry);
  }

  const byClue = new Map<string, { clue: Clue; people: SolverEntry[] }>();
  for (const s of solvers) {
    if (s.clue === null) continue;
    const key = `${s.clue.direction}-${s.clue.number}`;
    const group = byClue.get(key);
    if (group === undefined) byClue.set(key, { clue: s.clue, people: [s] });
    else group.people.push(s);
  }
  const groups = [...byClue.values()].sort(
    (a, b) =>
      a.clue.number - b.clue.number ||
      a.clue.direction.localeCompare(b.clue.direction),
  );

  return { solvers, watching, groups };
}

/**
 * Whether the roster's "Go to" action is live for this entry: only when they hold a live
 * cursor right now (PROTOCOL.md §4, §9). No cursor (including self, who never carries `at`)
 * yields no jump target, so the action is absent or disabled rather than jumping nowhere.
 * The iOS twin is `RosterList.canJump`.
 */
export function canJump(entry: SolverEntry): boolean {
  return entry.at !== null;
}

/** Teammates on a clue, keyed `${direction}-${number}` so a clue row looks itself up in O(1). */
export type CluePresence = ReadonlyMap<string, readonly SolverEntry[]>;

/**
 * Presence in the lists: which teammates sit on each clue right now, so a clue row can mark
 * itself with their colored dots. Derived straight off the roster's `groups` (already
 * people-by-clue, ordered by number then across before down), with self dropped: your own
 * position is the amber active row, never a dot. A clue nobody else is on has no entry, so the
 * common row renders exactly as before, and an empty roster (no cursors) yields an empty map.
 * Disconnected teammates and spectators never reach `groups`, so they never leave a dot behind.
 */
export function cluePresence(roster: Roster): CluePresence {
  const byClue = new Map<string, readonly SolverEntry[]>();
  for (const group of roster.groups) {
    const teammates = group.people.filter((s) => !s.self);
    if (teammates.length === 0) continue;
    byClue.set(`${group.clue.direction}-${group.clue.number}`, teammates);
  }
  return byClue;
}
