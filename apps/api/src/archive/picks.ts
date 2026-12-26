// The Archive read model behind GET /games/{id}/picks: the moments a completed game's endgame
// stops on, each with the sentences to say (design/post-game/ENDGAME.md sections 5, 6, 7.2 and 8;
// PROTOCOL.md section 12). The sibling of keystrokes.ts and the same split: every decision is pure
// and lives in @crossy/endgame, pinned by vectors/endgame, and this module is the IO half.
//
// A room's picks are chosen once and kept (ruling 9). The first read of a completed room computes
// them with `pickMoments` under the running PICKER_VERSION, and its titles with `titles` under
// TITLES_VERSION (section 5.9), inserts both into `game_picks` with ON CONFLICT (game_id) DO
// NOTHING, and serves what is stored; every later read serves the stored row. So a retune of the
// picker or the titles never changes an old room behind its back, two first reads at once store
// one row, and a room picked by an earlier version is still served as that version. A row stored
// before titles has none and is served without them, and so is a row whose titles another version
// of their rule stored; deleting the row re-picks the room, titles and all, under the running
// versions. Sentences and title lines are derived on read from the stored facts (`picksBody`),
// never stored.
//
// INV-7: the API is the single writer of `game_picks` (migration 0016). The picker also reads the
// session's `cell_events`, `check_events` and `check_vote_events` under SELECT-only grants
// (migrations 0008 and 0015), and writes none of them.
//
// INV-6 (ENDGAME.md section 7.4): picks hold no letter. The play log they are computed from does
// hold every typed letter, and it is dropped here. A stored pick and `PicksView` are user ids,
// squares, clues, seconds and whole numbers: neither has a field a letter could ride in, so a leak
// would be a type error, not a missed strip.
//
// This module does not import keystrokes.ts, and must not. Share code may read picks (section
// 7.4) and can never reach the keystrokes read model, by any chain of imports (the
// `share-never-reads-keystrokes` boundary rule). Both read models take their rows from
// play-log-inputs.ts instead, and each keeps its own result.
import { and, asc, eq, inArray, lte } from "drizzle-orm";
import { schema } from "@crossy/db";
import {
  PICKER_NUMBERS,
  PICKER_VERSION,
  TITLES_VERSION,
  pickMoments,
  picksBody,
  titles,
} from "@crossy/endgame";
import type {
  CheckRow,
  EndgamePick,
  PicksBody,
  StoredPicks,
  Titles,
  VoteRow,
} from "@crossy/endgame";
import type { Db } from "../db/client";
import { playLogInputs } from "./play-log-inputs";

/**
 * The picks response, exactly (ENDGAME.md section 7.2): `{ pickerVersion, picks }`, each pick its
 * slot, kind, two times, squares and sentences. `pickerVersion` is the rule that chose `picks`.
 */
export type PicksView = PicksBody;

/**
 * The `game_picks.picks` column: the structured picks and the window they were chosen with, and
 * from section 5.9 the structured titles with the version of their rule. A row stored before
 * titles has neither title field.
 */
interface StoredColumn {
  readonly windowSeconds: number;
  readonly picks: EndgamePick[];
  readonly titlesVersion?: number;
  readonly titles?: Titles;
}

/**
 * A game's picks: the stored row, or on the first read the computed and stored one. Returns
 * `null` when the game does not exist.
 *
 * Gating is the caller's, exactly as for `gameAnalysis`: the route reaches this only for a
 * completed game and a member, so nothing is ever stored for a game that is not completed. The
 * first read reads one game's whole event log, so this must stay off any list path.
 */
export async function gamePicks(
  db: Db,
  gameId: string,
): Promise<PicksView | null> {
  const stored = await storedPicks(db, gameId);
  if (stored !== null) return picksBody(stored);

  const inputs = await playLogInputs(db, gameId);
  if (inputs === null) return null;
  const [checks, votes, members] = await Promise.all([
    checkRows(db, gameId),
    voteRows(db, gameId),
    membersAtCompletion(db, gameId),
  ]);
  const picks = pickMoments(
    inputs.events,
    inputs.solution,
    inputs.words,
    checks,
    votes,
    PICKER_NUMBERS,
  );
  const column: StoredColumn = {
    windowSeconds: PICKER_NUMBERS.windowSeconds,
    picks,
    titlesVersion: TITLES_VERSION,
    titles: titles({ ...inputs, checks, votes, members }),
  };
  await db
    .insert(schema.gamePicks)
    .values({ gameId, pickerVersion: PICKER_VERSION, picks: column })
    .onConflictDoNothing({ target: schema.gamePicks.gameId });

  // Serve what is stored: if another first read won the insert, its row is the room's picks.
  const kept = await storedPicks(db, gameId);
  return picksBody(
    kept ?? {
      pickerVersion: PICKER_VERSION,
      windowSeconds: column.windowSeconds,
      picks,
      ...(column.titles === undefined ? {} : { titles: column.titles }),
    },
  );
}

/** A room's rarest title as others in its crew may know it: no line and no clue. */
export interface RarestTitle {
  readonly kind: string;
  readonly userIds: readonly string[];
  readonly cells: readonly number[];
}

/**
 * The rarest title of each of these completed games, the last its reveal plays, or null for one that
 * earned none. What is stored is read at once; a room nobody has opened the finish of is picked now, and
 * kept, so that is paid once. Gating is the caller's, as for `gamePicks`.
 */
export async function rarestTitles(
  db: Db,
  gameIds: readonly string[],
  atOnce = 3,
): Promise<ReadonlyMap<string, RarestTitle | null>> {
  const found = new Map<string, RarestTitle | null>();
  if (gameIds.length === 0) return found;
  const rows = await db
    .select({
      gameId: schema.gamePicks.gameId,
      picks: schema.gamePicks.picks,
    })
    .from(schema.gamePicks)
    .where(inArray(schema.gamePicks.gameId, [...gameIds]));
  for (const row of rows) {
    const { titles: stored, titlesVersion } = row.picks as StoredColumn;
    const last =
      titlesVersion === TITLES_VERSION ? stored?.reveal.at(-1) : undefined;
    found.set(row.gameId, last ?? null);
  }
  const unpicked = gameIds.filter((id) => !found.has(id));
  for (let i = 0; i < unpicked.length; i += atOnce)
    await Promise.all(
      unpicked.slice(i, i + atOnce).map(async (gameId) => {
        const picks = await gamePicks(db, gameId);
        found.set(gameId, picks?.titles?.reveal.at(-1) ?? null);
      }),
    );
  return found;
}

async function storedPicks(
  db: Db,
  gameId: string,
): Promise<StoredPicks | null> {
  const rows = await db
    .select({
      pickerVersion: schema.gamePicks.pickerVersion,
      picks: schema.gamePicks.picks,
    })
    .from(schema.gamePicks)
    .where(eq(schema.gamePicks.gameId, gameId))
    .limit(1);
  const row = rows[0];
  if (row === undefined) return null;
  const column = row.picks as StoredColumn;
  // Titles stored under another version of their rule are not read: their shape is that
  // version's, and this build reads only its own.
  const readable =
    column.titles !== undefined && column.titlesVersion === TITLES_VERSION;
  return {
    pickerVersion: row.pickerVersion,
    windowSeconds: column.windowSeconds,
    picks: column.picks,
    ...(readable ? { titles: column.titles } : {}),
  };
}

/**
 * The room's members when it completed, in the order they joined (section 5.9): the referee
 * needs a room of two or more. Someone who joined after the finish was not there. `joined_at`
 * against `completed_at` exactly as the keystrokes gate compares them (section 7.3); `game_state`
 * under the API's SELECT-only grant (migration 0005).
 */
async function membersAtCompletion(db: Db, gameId: string): Promise<string[]> {
  const rows = await db
    .select({ userId: schema.memberships.userId })
    .from(schema.memberships)
    .innerJoin(
      schema.gameState,
      eq(schema.gameState.gameId, schema.memberships.gameId),
    )
    .where(
      and(
        eq(schema.memberships.gameId, gameId),
        lte(schema.memberships.joinedAt, schema.gameState.completedAt),
      ),
    )
    .orderBy(asc(schema.memberships.joinedAt), asc(schema.memberships.userId));
  return rows.map((r) => r.userId);
}

/** The room's accepted checks, as data (migration 0015's grant). Time is epoch milliseconds. */
async function checkRows(db: Db, gameId: string): Promise<CheckRow[]> {
  const rows = await db
    .select({
      seq: schema.checkEvents.seq,
      userId: schema.checkEvents.userId,
      at: schema.checkEvents.at,
    })
    .from(schema.checkEvents)
    .where(eq(schema.checkEvents.gameId, gameId))
    .orderBy(asc(schema.checkEvents.seq));
  return rows.map((r) => ({
    seq: r.seq,
    userId: r.userId,
    at: new Date(r.at).getTime(),
  }));
}

/** The room's check-vote rows, as data (migration 0015's grant). The reason is not read. */
async function voteRows(db: Db, gameId: string): Promise<VoteRow[]> {
  const rows = await db
    .select({
      seq: schema.checkVoteEvents.seq,
      kind: schema.checkVoteEvents.kind,
      userId: schema.checkVoteEvents.userId,
      approve: schema.checkVoteEvents.approve,
      voteSeq: schema.checkVoteEvents.voteSeq,
      electorate: schema.checkVoteEvents.electorate,
      outcome: schema.checkVoteEvents.outcome,
      at: schema.checkVoteEvents.at,
    })
    .from(schema.checkVoteEvents)
    .where(eq(schema.checkVoteEvents.gameId, gameId))
    .orderBy(asc(schema.checkVoteEvents.seq));
  return rows.map((r) => ({
    seq: r.seq,
    kind: r.kind as VoteRow["kind"],
    userId: r.userId,
    approve: r.approve,
    voteSeq: r.voteSeq,
    electorate: r.electorate,
    outcome: r.outcome as VoteRow["outcome"],
    at: new Date(r.at).getTime(),
  }));
}
