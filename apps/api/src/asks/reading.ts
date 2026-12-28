// What waits for one person (PROTOCOL.md section 12h): the reads home and a room each ask. Only the person
// asked is ever an argument here, so nobody can be answered with somebody else's.
import { askListed } from "@crossy/protocol";
import type { AskedRoom, Asks, ClueAsk, RoomAsks } from "@crossy/protocol";
import type { Db } from "../db/client";
import type { Refusal } from "./errors";
import { asksOf, placeIn } from "./repository";
import type { AskRow } from "./repository";

export const isListed = ({ facts, filled, ask }: AskRow): boolean =>
  askListed(facts, { filled, wasFilled: ask.wasFilled });

/** Every room somebody waits for an answer in, the one asked in last first. */
export async function asksFor(db: Db, userId: string): Promise<Asks> {
  const rooms = new Map<string, AskedRoom & { asks: ClueAsk[] }>();
  // The rows come latest first, so the rooms and the asks in each do too.
  for (const row of (await asksOf(db, userId)).filter(isListed)) {
    const { face, name, muted, facts, ask } = row;
    const room = rooms.get(face.gameId);
    if (room !== undefined) room.asks.push(ask);
    else
      rooms.set(face.gameId, {
        ...face,
        name,
        inRoom: facts.inRoom,
        muted,
        asks: [ask],
      });
  }
  return { rooms: [...rooms.values()] };
}

/** The same of one room, for somebody in it. */
export async function roomAsksFor(
  db: Db,
  gameId: string,
  userId: string,
): Promise<RoomAsks | Refusal> {
  const place = await placeIn(db, gameId, userId);
  if (place === null) return { error: "GAME_NOT_FOUND" };
  if (place.role === null) return { error: "NOT_PARTICIPANT" };
  const rows = await asksOf(db, userId, gameId);
  return {
    muted: place.muted,
    asks: rows.filter(isListed).map(({ ask }) => ask),
  };
}
