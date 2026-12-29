// The colours a room keeps (PROTOCOL.md section 12g; DESIGN.md D40). `memberships.slot` is written as a
// person takes their seat and again only when they choose another. The rules for who gets which are
// packages/protocol's, pinned by vectors/identity/kept-colors.json.
//
// A seat from before slots were kept has none, and its room is coloured by the rule over who is in it. So
// before the first change to who is in such a room, or to a colour, everyone's slot is written down as it
// is, and nobody is repainted by it.
import { and, asc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { schema } from "@crossy/db";
import { assignRoomSlots, freeSlots, slotOnJoining } from "@crossy/protocol";
import type { RoomColour, Slots } from "@crossy/protocol";
import { chairsIn, lockCrew, setSlot, slotsOf } from "../crews/repository";
import type { Reader } from "../crews/repository";
import type { Db, DbTx } from "../db/client";
import { chosenSlotOf, setChosenSlot } from "../identity/chosen-slot";

const { gameState, games, memberships } = schema;

/**
 * Hold a room until the transaction ends, and its crew after it: whoever comes in, goes or chooses a colour
 * does so one at a time. A path that has the crew of a crew's room already holds what it needs. Answers
 * with the crew.
 */
export async function holdRoom(
  tx: DbTx,
  gameId: string,
): Promise<string | null> {
  const rows = await tx
    .select({ crewId: games.crewId })
    .from(games)
    .where(eq(games.gameId, gameId))
    .for("no key update");
  const crewId = rows[0]?.crewId ?? null;
  if (crewId !== null) await lockCrew(tx, crewId);
  return crewId;
}

interface Colours {
  readonly crewId: string | null;
  /** What everyone in the room wears. */
  readonly worn: Slots;
  /** What the people of the room's crew have, those only asked included. */
  readonly held: Slots;
  /** Whether somebody's slot is still to be written down. */
  readonly unkept: boolean;
}

async function coloursIn(db: Reader, gameId: string): Promise<Colours> {
  const seats = await db
    .select({
      userId: memberships.userId,
      joinedAt: memberships.joinedAt,
      slot: memberships.slot,
    })
    .from(memberships)
    .where(eq(memberships.gameId, gameId));
  const [game] = await db
    .select({ crewId: games.crewId, crewSlots: games.crewSlots })
    .from(games)
    .where(eq(games.gameId, gameId));
  const crewId = game?.crewId ?? null;
  return {
    crewId,
    worn: Object.fromEntries(
      assignRoomSlots(
        seats.map((s) => ({ ...s, joinedAt: s.joinedAt.toISOString() })),
        game?.crewSlots ?? {},
      ),
    ),
    held: crewId === null ? {} : slotsOf(await chairsIn(db, crewId)),
    unkept: seats.some((s) => s.slot === null),
  };
}

/** Write slots down where there are none. One that is written stands. */
async function keep(
  tx: DbTx,
  slots: readonly { gameId: string; userId: string; slot: number }[],
): Promise<void> {
  if (slots.length === 0) return;
  await tx.execute(sql`update ${memberships} set slot = kept.slot
    from jsonb_to_recordset(${JSON.stringify(slots)}::jsonb)
      as kept("gameId" uuid, "userId" uuid, slot smallint)
    where ${memberships.gameId} = kept."gameId" and ${memberships.userId} = kept."userId"
      and ${memberships.slot} is null`);
}

const rowsOf = (gameId: string, worn: Slots) =>
  Object.entries(worn).map(([userId, slot]) => ({ gameId, userId, slot }));

/** The same, with everyone's written down first. The room is held. */
export async function keepColours(tx: DbTx, gameId: string): Promise<Colours> {
  const colours = await coloursIn(tx, gameId);
  if (colours.unkept) await keep(tx, rowsOf(gameId, colours.worn));
  return colours;
}

/** The colour for somebody taking a seat. The room is held. */
export async function slotForNewSeat(
  tx: DbTx,
  gameId: string,
  userId: string,
): Promise<number> {
  const { worn, held } = await keepColours(tx, gameId);
  return slotOnJoining(userId, worn, held, await chosenSlotOf(tx, userId));
}

/**
 * Remember what somebody wore in a crew's room, where that room has the crew's colours, as their seat goes.
 * Their squares are still theirs on the crew's table (crews/tiles.ts), and a seat is all else that knew.
 * `gameId` alone, or every such room of theirs. The rooms are held, and the seats written down.
 */
export async function rememberColours(
  tx: DbTx,
  userId: string,
  gameId?: string,
): Promise<void> {
  await tx.execute(sql`update ${games}
    set crew_slots = ${games.crewSlots} || jsonb_build_object(${userId}::text, ${memberships.slot})
    from ${memberships}
    where ${memberships.gameId} = ${games.gameId} and ${memberships.userId} = ${userId}
      and ${memberships.slot} is not null and ${games.crewSlots} is not null
      ${gameId === undefined ? sql`` : sql`and ${games.gameId} = ${gameId}`}`);
}

/**
 * Hold every crew's room a person has a seat in, before anything else is: the first cleanup of account
 * deletion, since a game comes before a crew in the order every path takes, and the last one writes there.
 */
export async function holdCrewRoomsOf(tx: DbTx, userId: string): Promise<void> {
  const theirs = tx
    .select({ gameId: memberships.gameId })
    .from(memberships)
    .where(eq(memberships.userId, userId));
  await tx
    .select({ gameId: games.gameId })
    .from(games)
    .where(and(inArray(games.gameId, theirs), isNotNull(games.crewSlots)))
    .orderBy(asc(games.gameId))
    .for("no key update");
}

/**
 * Write down the colours of every room a person is about to leave for good, so their going repaints nobody.
 * A cleanup of account deletion (identity/deletion.ts), after the ones that hold a crew: rows of seats come
 * last everywhere, and these are taken in order.
 */
export async function keepRoomColours(tx: DbTx, userId: string): Promise<void> {
  const theirs = tx
    .select({ gameId: memberships.gameId })
    .from(memberships)
    .where(eq(memberships.userId, userId));
  const unkept = tx
    .select({ gameId: memberships.gameId })
    .from(memberships)
    .where(and(inArray(memberships.gameId, theirs), isNull(memberships.slot)));
  const seats = await tx
    .select({
      gameId: memberships.gameId,
      userId: memberships.userId,
      joinedAt: memberships.joinedAt,
      slot: memberships.slot,
      crewSlots: games.crewSlots,
    })
    .from(memberships)
    .innerJoin(games, eq(games.gameId, memberships.gameId))
    .where(inArray(memberships.gameId, unkept))
    .orderBy(asc(memberships.gameId), asc(memberships.userId))
    .for("update", { of: memberships });
  const rooms = new Map<string, typeof seats>();
  for (const seat of seats)
    rooms.set(seat.gameId, [...(rooms.get(seat.gameId) ?? []), seat]);
  await keep(
    tx,
    [...rooms].flatMap(([gameId, people]) =>
      rowsOf(
        gameId,
        Object.fromEntries(
          assignRoomSlots(
            people.map((p) => ({ ...p, joinedAt: p.joinedAt.toISOString() })),
            people[0]!.crewSlots ?? {},
          ),
        ),
      ),
    ),
  );
  await rememberColours(tx, userId);
}

/** Somebody's own colour in a room and the ones they may change to. Null when they have no seat in it. */
export async function colourFor(
  db: Reader,
  gameId: string,
  userId: string,
): Promise<RoomColour | null> {
  return colourOf(await coloursIn(db, gameId), userId);
}

function colourOf(
  { worn, held }: Pick<Colours, "worn" | "held">,
  userId: string,
): RoomColour | null {
  const slot = worn[userId];
  return slot === undefined
    ? null
    : { slot, free: freeSlots(userId, worn, held) };
}

/** How a room ended. */
type GameEnd = "solved" | "closed";

export type Chosen =
  | { readonly colour: RoomColour }
  | { readonly error: "NOT_PARTICIPANT" }
  | { readonly error: "GAME_ENDED"; readonly how: GameEnd }
  | { readonly error: "COLOUR_TAKEN"; readonly colour: RoomColour };

/**
 * Give somebody the colour they chose, here, in the room's crew if they have a chair in it, and as the last
 * one they chose, or none of it. A room that is over keeps the colours it ended with.
 */
export async function chooseColour(
  db: Db,
  gameId: string,
  userId: string,
  slot: number,
): Promise<Chosen> {
  return db.transaction(async (tx): Promise<Chosen> => {
    await holdRoom(tx, gameId);
    const { worn, held, crewId } = await coloursIn(tx, gameId);
    const now = colourOf({ worn, held }, userId);
    if (now === null) return { error: "NOT_PARTICIPANT" };
    const how = await endOf(tx, gameId);
    if (how !== null) return { error: "GAME_ENDED", how };
    if (slot !== now.slot && !now.free.includes(slot))
      return { error: "COLOUR_TAKEN", colour: now };

    const then = { ...worn, [userId]: slot };
    await keep(tx, rowsOf(gameId, then));
    await tx
      .update(memberships)
      .set({ slot })
      .where(
        and(eq(memberships.gameId, gameId), eq(memberships.userId, userId)),
      );
    const theirs = held[userId];
    // Their colour here can be one somebody in the crew took in another of its games. That person has it.
    const freeThere = !Object.entries(held).some(
      ([id, other]) => id !== userId && other === slot,
    );
    const moves = theirs !== undefined && theirs !== slot && freeThere;
    if (moves) await setSlot(tx, crewId!, userId, slot);
    await setChosenSlot(tx, userId, slot);
    return {
      colour: colourOf(
        { worn: then, held: moves ? { ...held, [userId]: slot } : held },
        userId,
      )!,
    };
  });
}

/** Null while it is being solved. The session writes it (INV-7). */
export async function endOf(tx: DbTx, gameId: string): Promise<GameEnd | null> {
  const [state] = await tx
    .select({
      completedAt: gameState.completedAt,
      abandonedAt: gameState.abandonedAt,
    })
    .from(gameState)
    .where(eq(gameState.gameId, gameId));
  if ((state?.completedAt ?? null) !== null) return "solved";
  return (state?.abandonedAt ?? null) !== null ? "closed" : null;
}
