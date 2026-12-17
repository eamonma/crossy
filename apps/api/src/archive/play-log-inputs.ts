// What `playLog` (@crossy/endgame) takes, read from the database as plain data: a game's
// keystrokes, its solution and its clue list (design/post-game/ENDGAME.md section 8). The two
// endgame read models share this one read, keystrokes.ts and picks.ts, so they cannot disagree
// about a game's log.
//
// The join is sound because the events' `cell` space and the solution's are one space. Both
// come from the stored `games.puzzle_snapshot`: the session hydrated its comparator from it
// while the game was live, and the solution and the clue list are lifted from it here.
//
// This module returns inputs, not a payload. It holds the solution and every typed letter, as
// analysis.ts does for its own projection, and nothing here is served: each read model hands
// these to a pure function and returns that function's typed result (INV-6). It is its own
// module, apart from keystrokes.ts, so that picks.ts does not import the keystrokes read model:
// share code may read picks and must never reach the letters (the
// share-never-reads-keystrokes boundary rule is transitive).
import { asc, eq } from "drizzle-orm";
import { schema } from "@crossy/db";
import type { Word } from "@crossy/endgame";
import type { Solution, SolveEvent } from "@crossy/engine";
import { serverPuzzleToSolution } from "@crossy/protocol";
import type { ServerPuzzle } from "@crossy/protocol";
import type { Db } from "../db/client";

/** The three arguments of `playLog`, and the grid's shape, which the titles' regions read. */
export interface PlayLogInputs {
  readonly events: SolveEvent[];
  readonly solution: Solution;
  readonly words: Word[];
  readonly grid: { readonly rows: number; readonly cols: number };
}

/**
 * Read a game's play log inputs. Returns `null` when the game does not exist.
 *
 * A pure read under the API's existing grants: its own `games`, and `cell_events` SELECT-only
 * (migration 0008). It writes no table, so single-writer (INV-7) is untouched. It reads one
 * game's whole event log, so it must stay off any list path. Gating is the route's.
 */
export async function playLogInputs(
  db: Db,
  gameId: string,
): Promise<PlayLogInputs | null> {
  const snapshot = await db
    .select({ puzzleSnapshot: schema.games.puzzleSnapshot })
    .from(schema.games)
    .where(eq(schema.games.gameId, gameId))
    .limit(1);
  if (snapshot.length === 0) return null;

  // Every keystroke, in the actor's write order. `(game_id, seq)` is the primary key, so this
  // is an index range scan. `value` is what the member typed.
  const rows = await db
    .select({
      seq: schema.cellEvents.seq,
      cell: schema.cellEvents.cell,
      userId: schema.cellEvents.userId,
      value: schema.cellEvents.value,
      at: schema.cellEvents.at,
    })
    .from(schema.cellEvents)
    .where(eq(schema.cellEvents.gameId, gameId))
    .orderBy(asc(schema.cellEvents.seq));

  // The package takes time as epoch milliseconds, as data (INV-9). `new Date(...).getTime()`
  // holds whether the driver hands back a Date or an ISO string, as in analysis.ts.
  const events: SolveEvent[] = rows.map((r) => ({
    seq: r.seq,
    cell: r.cell,
    userId: r.userId,
    value: r.value,
    at: new Date(r.at).getTime(),
  }));

  // The solution, through the one extraction the session's live comparator and the analysis
  // bundle also use. It is an argument to `playLog` and nothing else reads it.
  const puzzle = snapshot[0]!.puzzleSnapshot as ServerPuzzle;
  const solution = serverPuzzleToSolution(puzzle);

  // The clue list as data. A clue's squares are its `cellIndices`, which ingestion derived
  // from the grid once and stored on the snapshot: the same reading analysis.ts makes for its
  // title slots, and the only model of a word's squares on the server. The clue's text is not
  // read; the device holds it from the game view.
  const words: Word[] = [
    ...puzzle.clues.across.map((clue): Word => ({
      number: clue.number,
      direction: "across",
      cells: clue.cellIndices,
    })),
    ...puzzle.clues.down.map((clue): Word => ({
      number: clue.number,
      direction: "down",
      cells: clue.cellIndices,
    })),
  ];

  return {
    events,
    solution,
    words,
    grid: { rows: puzzle.rows, cols: puzzle.cols },
  };
}
