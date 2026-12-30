// What a shared solve is made from, read once: everything on the pictures (record/) and on the page behind the link
// (shell.ts). design/post-game/SHARE.md.
//
// It reads the API's own analysis and picks and forks neither: who owns each square, the order they went in, the active
// time, and what each person was like in the words every screen says (personalityNames.ts, PERSONALITIES.md). The name
// alone, with no counted line: everyone is set one under another, where two counts would read as a ranking.
//
// INV-6: of the puzzle only the black squares and the grid's size are read, taken out of `puzzle_snapshot` in SQL as the
// game view does, so the jsonb with the solution never enters the process. Everything else is who, in what order, how
// long, and names. `SharedSolve` has no field a letter could be in.
import { eq, sql } from "drizzle-orm";
import { schema } from "@crossy/db";
import { Copy } from "@crossy/copy/server";
import { assignRoomSlots } from "@crossy/protocol";
import type { Db } from "../db/client";
import { gameAnalysis } from "../archive/analysis";
import { gamePicks } from "../archive/picks";
import { personalityNameOf } from "./personalityNames";
import type { SharedPerson, SharedSolve } from "./record/solve";

const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

/** "17 Jul 2026", in UTC and with English months: whoever opens a link is nobody this server knows, and a day in this
 * order is read the same everywhere. */
export function sayDay(d: Date): string {
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]!} ${d.getUTCFullYear()}`;
}
/** "1 hr 20 min", as the label of a crew's record has it. */
export function sayTime(seconds: number): string {
  const { underMinute, minutes, hours, hoursMinutes } = Copy.share.time;
  const all = Math.round(seconds / 60);
  if (all < 1) return underMinute;
  const rest = minutes({ count: all % 60 });
  if (all < 60) return rest;
  const whole = hours({ count: Math.floor(all / 60) });
  return all % 60 === 0 ? whole : hoursMinutes({ hours: whole, minutes: rest });
}

export interface ShareAssembly {
  readonly solve: SharedSolve;
  /** What each of `solve.people` was like, as the key the room keeps. Null where nothing says. */
  readonly kinds: readonly (string | null)[];
}

/**
 * A completed game as it is shared, or null for one that does not exist or is not completed: the analysis endpoint's own
 * gate. What it says of the game never changes (INV-4). A name in it does, when its person changes it.
 */
export async function assembleShareCard(
  db: Db,
  gameId: string,
): Promise<ShareAssembly | null> {
  const [row] = await db
    .select({
      completedAt: schema.gameState.completedAt,
      name: schema.games.name,
      crewSlots: schema.games.crewSlots,
      rows: sql<number>`(${schema.games.puzzleSnapshot} ->> 'rows')::int`,
      cols: sql<number>`(${schema.games.puzzleSnapshot} ->> 'cols')::int`,
      blocks: sql<number[] | null>`${schema.games.puzzleSnapshot} -> 'blocks'`,
      title: schema.puzzles.title,
    })
    .from(schema.games)
    .innerJoin(
      schema.puzzles,
      eq(schema.puzzles.puzzleId, schema.games.puzzleId),
    )
    .leftJoin(
      schema.gameState,
      eq(schema.gameState.gameId, schema.games.gameId),
    )
    .where(eq(schema.games.gameId, gameId))
    .limit(1);
  if (row === undefined || row.completedAt === null) return null;

  const members = await db
    .select({
      userId: schema.memberships.userId,
      name: schema.users.displayName,
      joinedAt: schema.memberships.joinedAt,
      slot: schema.memberships.slot,
    })
    .from(schema.memberships)
    .innerJoin(schema.users, eq(schema.users.userId, schema.memberships.userId))
    .where(eq(schema.memberships.gameId, gameId));
  const [bundle, picks] = await Promise.all([
    gameAnalysis(db, gameId),
    gamePicks(db, gameId),
  ]);
  if (bundle === null) return null;

  // The colours the room kept (D40), and a crew's own given first (D37), as the session gives them.
  const slots = assignRoomSlots(
    members.map(({ userId, joinedAt, slot }) => ({
      ...{ userId, slot },
      joinedAt: joinedAt.toISOString(),
    })),
    row.crewSlots ?? {},
  );
  // Everyone with a personality as they are sent, which is by first square and never by a number, then anyone else who
  // owns a square in the order they came in, then whoever has left the room since.
  const kindOf = new Map(
    (picks?.personalities ?? []).map(({ userId, name }) => [userId, name.key]),
  );
  const owners = new Set(Object.values(bundle.owners));
  const nameOf = new Map(
    [...members]
      .sort(
        (a, b) =>
          a.joinedAt.getTime() - b.joinedAt.getTime() ||
          (a.userId < b.userId ? -1 : 1),
      )
      .map(({ userId, name }) => [userId, name]),
  );
  const ids = [
    ...new Set([
      ...kindOf.keys(),
      ...[...nameOf.keys()].filter((id) => owners.has(id)),
      ...[...owners].sort(),
    ]),
  ];
  const place = new Map(ids.map((id, i) => [id, i]));

  const { rows, cols } = row;
  const black = new Set(row.blocks ?? []);
  const cells = Array.from({ length: rows * cols }, (_, cell) => cell);
  const order = bundle.sequence.map(({ cell }) => cell);
  const untitled = Copy.share.card.untitled({ rows, cols });
  return {
    solve: {
      title: row.title ?? row.name ?? untitled,
      facts: [
        sayDay(row.completedAt),
        // A game with no log has no time, and the day stands alone.
        ...(order.length > 0 ? [sayTime(bundle.momentum.durationSeconds)] : []),
      ],
      ...{ rows, cols, order },
      mask: Array.from({ length: rows }, (_, r) =>
        cells
          .slice(r * cols, (r + 1) * cols)
          .map((cell) => (black.has(cell) ? "#" : "."))
          .join(""),
      ),
      people: ids.map((id): SharedPerson => {
        const kind = kindOf.get(id);
        return {
          // Nameless, and gone from the room, are both said the same way.
          name: nameOf.get(id) ?? Copy.common.someone,
          slot: slots.get(id) ?? null,
          // A kind this build does not know credits them with their name alone (PROTOCOL.md section 12).
          persona: kind === undefined ? null : personalityNameOf(kind),
        };
      }),
      squares: cells.map(
        (cell) => place.get(bundle.owners[cell] ?? "") ?? null,
      ),
      instead: { name: Copy.common.someone, title: untitled },
    },
    kinds: ids.map((id) => kindOf.get(id) ?? null),
  };
}
