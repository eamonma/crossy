// The Archive read model behind GET /games/{id}/keystrokes: a completed game's play log
// (design/post-game/ENDGAME.md sections 4, 7.1 and 8; PROTOCOL.md section 12). The sibling of
// analysis.ts and the same split: the projection is pure and lives in a package (`playLog`,
// @crossy/endgame, pinned by vectors/endgame/play-log.json), and this module is its IO half.
// It hands the game's rows over as plain data (play-log-inputs.ts reads them, for this module
// and for picks.ts). It decides nothing: the clock, correctness, placements and word rows are
// all the package's.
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
//   letter-free by construction. Do not re-export this module to get around it, and do not
//   import it from picks.ts, which share code may read.
import { playLog } from "@crossy/endgame";
import type { PlayLog } from "@crossy/endgame";
import type { Db } from "../db/client";
import { playLogInputs } from "./play-log-inputs";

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
 * A pure read under the API's existing grants (play-log-inputs.ts). It reads one game's whole
 * event log, so it must stay off any list path.
 *
 * Gating is the caller's, not this function's, exactly as for `gameAnalysis`.
 */
export async function gameKeystrokes(
  db: Db,
  gameId: string,
): Promise<PlayLog | null> {
  const cached = keystrokesCache.get(gameId);
  if (cached !== undefined) return cached;

  const inputs = await playLogInputs(db, gameId);
  if (inputs === null) return null;

  const log = playLog(inputs.events, inputs.solution, inputs.words);

  // Write-once (INV-4): this entry is never stale and never needs invalidation.
  keystrokesCache.set(gameId, log);
  return log;
}
