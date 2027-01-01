// The Archive read model behind GET /games/{id}/keystrokes: a completed game's play log
// (design/post-game/ENDGAME.md sections 4, 7.1 and 8; PROTOCOL.md section 12), and since D34
// the room's recorded reactions on the same clock. The sibling of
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
import { asc, eq } from "drizzle-orm";
import type { Context } from "hono";
import { schema } from "@crossy/db";
import { playLog, replayReactions } from "@crossy/endgame";
import type {
  PlayLog,
  PlayLogEvent,
  ReactionRecord,
  ReplayReaction,
} from "@crossy/endgame";
import type { SolveEvent } from "@crossy/engine";
import { REACTION_RECORD_WINDOW_MS } from "@crossy/protocol";
import type { Db } from "../db/client";
import { playLogInputs } from "./play-log-inputs";

/**
 * The keystrokes body (PROTOCOL.md section 12): the play log, with its `hand` on a letter that was
 * handwritten (D54), and `reactions` when the room has any (D34). Both absent, not empty, where
 * there are none, so every room finished before either shipped is served exactly the bytes it was
 * before.
 */
export type KeystrokesBody = Omit<PlayLog, "events"> & {
  readonly events: readonly (PlayLogEvent & { readonly hand?: string })[];
  readonly reactions?: readonly ReplayReaction[];
};

/** A read: the body and its entity tag. */
export interface KeystrokesRead {
  readonly body: KeystrokesBody;
  /** A strong entity tag that changes with each recorded reaction, and with each hand that is
   * gone (PROTOCOL.md section 12). */
  readonly etag: string;
}

/**
 * Bump when the body's projection changes for the same rows, so a stored copy made by an older
 * build is never answered 304.
 */
const TAG_VERSION = 1;

/**
 * How long past the reaction window the read keeps going back to the table: the session takes a
 * closed record within a second and writes it within its 5 s cadence, so a minute covers it.
 */
const REACTION_SETTLE_MS = 60_000;

interface Letters {
  readonly log: PlayLog;
  readonly events: readonly SolveEvent[];
  /** Epoch milliseconds, or null when the game has no completion stamp (never served). */
  readonly completedAt: number | null;
}

/**
 * Two write-once caches, the shape of analysis.ts's. A completed game's letters are frozen: its
 * log is terminal and append-only, so its input can never change (INV-4) and neither can its play
 * log, which is cached on first read. Its reactions are not frozen at completion: the session
 * records them for ten minutes more (D34), so until that window and a settle have passed each read
 * goes back to `reaction_events` (one index range scan) and only then is the whole read cached.
 * Its hands are never cached (D54): a hand is its writer's and goes when their account does, where a
 * letter stays. So a game that has any is read for them each time, and one that has none is frozen
 * as before, since a completed game gains none.
 * Keyed by gameId, never invalidated, held in this process's memory. The API is the single writer
 * of its own state (INV-7), so it adds no table, no column and no cross-writer coupling.
 *
 * Both sit behind the route's gates, never in front of them: the route decides who may read on
 * every request, and reaches this only for a completed game.
 */
const lettersCache = new Map<string, Letters>();
const frozenCache = new Map<string, KeystrokesRead>();

/**
 * Read a game's keystrokes body, on read. Returns `null` when the game does not exist.
 *
 * A pure read under the API's existing grants (play-log-inputs.ts; `game_state` SELECT, migration
 * 0005; `reaction_events` SELECT, migration 0019). It reads one game's whole event log, so it must
 * stay off any list path. `nowMs` is when the read happens, the window's clock.
 *
 * Gating is the caller's, not this function's, exactly as for `gameAnalysis`.
 */
export async function gameKeystrokes(
  db: Db,
  gameId: string,
  nowMs: number = Date.now(),
): Promise<KeystrokesRead | null> {
  const frozen = frozenCache.get(gameId);
  if (frozen !== undefined) return frozen;

  const letters = lettersCache.get(gameId) ?? (await readLetters(db, gameId));
  if (letters === null) return null;
  // Write-once (INV-4): the letters are never stale and never need invalidation.
  lettersCache.set(gameId, letters);

  const hands = await readHands(db, gameId);
  const records = await readReactionRecords(db, gameId);
  const reactions = replayReactions(letters.events, records);
  const lastId = records.reduce((max, r) => Math.max(max, r.id), 0);
  const log: KeystrokesBody =
    hands.size === 0
      ? letters.log
      : { ...letters.log, events: withHands(letters, hands) };
  const handsTag = hands.size === 0 ? "" : `.${hands.size}`;
  const read: KeystrokesRead = {
    body: reactions.length === 0 ? log : { ...log, reactions },
    etag: `"k${TAG_VERSION}.${letters.events.length}.${lastId}${handsTag}"`,
  };
  if (
    hands.size === 0 &&
    letters.completedAt !== null &&
    nowMs >=
      letters.completedAt + REACTION_RECORD_WINDOW_MS + REACTION_SETTLE_MS
  ) {
    frozenCache.set(gameId, read);
  }
  return read;
}

/** The play log, its raw keystrokes (the reactions' anchors) and the completion stamp. */
async function readLetters(db: Db, gameId: string): Promise<Letters | null> {
  const inputs = await playLogInputs(db, gameId);
  if (inputs === null) return null;
  const state = await db
    .select({ completedAt: schema.gameState.completedAt })
    .from(schema.gameState)
    .where(eq(schema.gameState.gameId, gameId))
    .limit(1);
  const completedAt = state[0]?.completedAt ?? null;
  return {
    log: playLog(inputs.events, inputs.solution, inputs.words),
    events: inputs.events,
    completedAt: completedAt === null ? null : new Date(completedAt).getTime(),
  };
}

/** The log's keystrokes with their hands. The log is the raw keystrokes in `seq` order, one each. */
function withHands(
  letters: Letters,
  hands: ReadonlyMap<number, string>,
): KeystrokesBody["events"] {
  return letters.log.events.map((event, i) => {
    const hand = hands.get(letters.events[i]!.seq);
    return hand === undefined ? event : { ...event, hand };
  });
}

/**
 * The hands of one game by `seq` (D54). Read here, apart from play-log-inputs.ts, because the picks
 * and the share card are made from that read, and somebody's writing is for the people who were in
 * the room. An index range scan, like the rest.
 */
async function readHands(
  db: Db,
  gameId: string,
): Promise<ReadonlyMap<number, string>> {
  const { seq, hand } = schema.cellHands;
  const rows = await db
    .select({ seq, hand })
    .from(schema.cellHands)
    .where(eq(schema.cellHands.gameId, gameId));
  return new Map(rows.map((row) => [row.seq, row.hand]));
}

/**
 * Every reaction record of one game (D34), as data. `(game_id, id)` is the primary key, so this
 * is an index range scan. A record holds no letter (INV-6).
 */
async function readReactionRecords(
  db: Db,
  gameId: string,
): Promise<ReactionRecord[]> {
  const rows = await db
    .select({
      id: schema.reactionEvents.id,
      afterSeq: schema.reactionEvents.afterSeq,
      at: schema.reactionEvents.at,
      userId: schema.reactionEvents.userId,
      emoji: schema.reactionEvents.emoji,
      cell: schema.reactionEvents.cell,
      count: schema.reactionEvents.count,
    })
    .from(schema.reactionEvents)
    .where(eq(schema.reactionEvents.gameId, gameId))
    .orderBy(asc(schema.reactionEvents.id));
  return rows.map((r) => ({ ...r, at: new Date(r.at).getTime() }));
}

/**
 * Serve a read (PROTOCOL.md section 12): a private cache policy that revalidates, its entity tag,
 * and `304` with no body when the caller's `If-None-Match` names it. Called only after the
 * route's gates, so a refused caller never sees a tag.
 */
export function respondKeystrokes(c: Context, read: KeystrokesRead): Response {
  // `private`: the response is one member's, and no shared cache may store it. `no-cache`: a
  // stored copy is revalidated before every reuse, so the gate decides every read, on a browser
  // two people share too.
  c.header("cache-control", "private, no-cache");
  c.header("etag", read.etag);
  if (c.req.header("if-none-match") === read.etag) {
    return c.body(null, 304);
  }
  // INV-6: `PlayLog` has no field read from the solution. Every `value` is a member's typed
  // `cell_events` value, and the solution reaches the body only as `correct` and `first`. A hand
  // is how that member wrote it. A
  // reaction is a user id, an emoji, a square, a count and a time.
  return c.json(read.body);
}
