// The Archive read model behind GET /games/{id}/keystrokes: a completed game's play log
// (design/post-game/ENDGAME.md sections 4, 7.1 and 8; PROTOCOL.md section 12). The sibling of
// analysis.ts and the same split: the projection is pure and lives in a package (`playLog`,
// @crossy/endgame, pinned by vectors/endgame/play-log.json), and this module is its IO half.
// It reads the game's rows and hands them over as plain data. It decides nothing: the clock,
// correctness, placements and word rows are all the package's.
//
// Like analysis.ts, the join is sound because the events' `cell` space and the solution's are
// one space. Both come from the stored `games.puzzle_snapshot`: the session hydrated its
// comparator from it while the game was live, and the solution and the clue list are lifted
// from it here.
//
// INV-6. This is the one payload that carries typed letters after the fact, so the argument is
// stated in full (ENDGAME.md section 7.4):
// - The return type is `PlayLog`, which has no field read from the solution. The solution goes
//   into `playLog` as an argument and comes back only as the two booleans `correct` and
//   `first`. Nothing is stripped, because nothing solution-typed is ever in the object.
// - Every `value` in it is a `cell_events.value`: a letter a member typed, which the session
//   broadcast to the room when it was typed.
// - Serving it is gated by the caller (games/routes.ts): completed games only, to people who
//   were members when the game completed. Computing it is safe; serving it for an ongoing or
//   abandoned game would make `correct` a free check.
// - Share code cannot reach this module: the `share-never-reads-keystrokes` boundary rule
//   (.dependency-cruiser.cjs) fails lint when any source file in apps/api/src/share reaches
//   it, directly or through a re-export, so the public share page and its card stay
//   letter-free by construction. Do not re-export this module to get around it.
import { asc, eq } from "drizzle-orm";
import { schema } from "@crossy/db";
import { playLog } from "@crossy/endgame";
import type { PlayLog, Word } from "@crossy/endgame";
import type { SolveEvent } from "@crossy/engine";
import { serverPuzzleToSolution } from "@crossy/protocol";
import type { ServerPuzzle } from "@crossy/protocol";
import type { Db } from "../db/client";

/**
 * The write-once cache, the shape of analysis.ts's. A completed game is frozen: its log is
 * terminal and append-only, so its input can never change (INV-4) and neither can its play log.
 * Keyed by gameId, never invalidated, held in this process's memory. The API is the single
 * writer of its own state (INV-7), so it adds no table, no column and no cross-writer coupling.
 *
 * It sits behind the route's gates, never in front of them: the route decides who may read on
 * every request, and reaches this only for a completed game, so the cache never holds an ongoing
 * game's log and never answers a caller the gate refused.
 */
const keystrokesCache = new Map<string, PlayLog>();

/**
 * Compute a game's play log, on read. Returns `null` when the game does not exist.
 *
 * A pure read under the API's existing grants: its own `games`, and `cell_events` SELECT-only
 * (migration 0008). It writes no table, so single-writer (INV-7) is untouched. It reads one
 * game's whole event log, so it must stay off any list path.
 *
 * Gating is the caller's, not this function's, exactly as for `gameAnalysis`.
 */
export async function gameKeystrokes(
  db: Db,
  gameId: string,
): Promise<PlayLog | null> {
  const cached = keystrokesCache.get(gameId);
  if (cached !== undefined) return cached;

  const snapshot = await db
    .select({ puzzleSnapshot: schema.games.puzzleSnapshot })
    .from(schema.games)
    .where(eq(schema.games.gameId, gameId))
    .limit(1);
  if (snapshot.length === 0) return null;

  // Every keystroke, in the actor's write order. `(game_id, seq)` is the primary key, so this
  // is an index range scan. `value` is selected to be served: it is what the member typed.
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
  // bundle also use. It is an argument to `playLog` and nothing else here reads it.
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

  const log = playLog(events, solution, words);

  // Write-once (INV-4): this entry is never stale and never needs invalidation.
  keystrokesCache.set(gameId, log);
  return log;
}
