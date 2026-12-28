// What asks somebody has not seen come to outside their room (design/solve/ASKING.md A21, A24): which one
// an ask is, which rooms are quiet, and whether anybody could ask at all. Pure.
import { askMuted } from "@crossy/protocol";
import type { AskedRoom, ClueAsk, Crew } from "@crossy/protocol";
import { clueKey } from "./marks";

/** Asking again is a new ask. */
export const askId = (gameId: string, ask: ClueAsk): string =>
  [gameId, clueKey(ask.clue), ask.by.userId, ask.askedAt].join(" ");

/** The room with what has not been seen in it, or null for nothing. */
export function freshIn<R extends Pick<AskedRoom, "gameId" | "asks">>(
  room: R,
  seen: (id: string) => boolean,
): R | null {
  const asks = room.asks.filter((ask) => !seen(askId(room.gameId, ask)));
  return asks.length === 0 ? null : { ...room, asks };
}

/** Muted, by the rule that keeps a phone silent (vectors/asks/phone.json). */
export const isQuiet = (
  room: Pick<AskedRoom, "gameId" | "muted" | "inRoom" | "asks">,
  crews: readonly Crew[],
): boolean =>
  room.asks.every(({ by }) =>
    askMuted({
      room: room.muted,
      crew:
        crews.find(({ on }) => on.some(({ gameId }) => gameId === room.gameId))
          ?.you.invitations ?? null,
      inRoom: room.inRoom,
      shared: crews
        .filter(({ people }) => people.some((p) => p.userId === by.userId))
        .map((crew) => crew.you.invitations),
    }),
  );

/** Whether an ask could come that would be said. Null is not known. */
export const couldAsk = ({
  rooms,
  muted,
  crews,
}: {
  /** The rooms the reader is in that are being solved. */
  readonly rooms: readonly string[] | null;
  readonly muted: (gameId: string) => boolean;
  readonly crews: readonly Crew[] | null;
}): boolean =>
  rooms === null ||
  crews === null ||
  crews.some((crew) => crew.you.invitations !== "muted") ||
  rooms.some((gameId) => !muted(gameId));
