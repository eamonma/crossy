// The waiting rooms this browser has been in, so that coming back leads into one: opening its address
// again, asking while a puzzle is being made, and the card on home. The server has no route yet that says
// what a person has running, so another device finds out when it asks (`SLOP_RUNNING`).
//
// What is kept is ids and the link's own token, for one account, and never a word, a title or a pattern.
import { isSlopToken } from "@crossy/protocol";

export interface LatelyRoom {
  readonly roomId: string;
  readonly token: string;
  /** This person asked. */
  readonly mine: boolean;
}

const KEY = "crossy-slop";
/** Newest first. Someone waits in one room, or in a friend's while their own is being made. */
const KEPT = 4;

const isRoom = (value: unknown): value is LatelyRoom => {
  const room = value as Partial<LatelyRoom> | null;
  return (
    typeof room?.roomId === "string" &&
    typeof room.token === "string" &&
    isSlopToken(room.token) &&
    typeof room.mine === "boolean"
  );
};

export function latelyIn(you: string): readonly LatelyRoom[] {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "null") as {
      readonly you?: unknown;
      readonly rooms?: unknown;
    } | null;
    return kept?.you === you && Array.isArray(kept.rooms)
      ? kept.rooms.filter(isRoom)
      : [];
  } catch {
    return [];
  }
}

function keep(you: string, rooms: readonly LatelyRoom[]): void {
  try {
    if (rooms.length === 0) localStorage.removeItem(KEY);
    else
      localStorage.setItem(
        KEY,
        JSON.stringify({ you, rooms: rooms.slice(0, KEPT) }),
      );
  } catch {
    // Blocked storage: the address still works, by its link.
  }
}

export function remember(you: string, room: LatelyRoom): void {
  keep(you, [room, ...latelyIn(you).filter((r) => r.roomId !== room.roomId)]);
}

export function forget(you: string, roomId: string): void {
  keep(
    you,
    latelyIn(you).filter((r) => r.roomId !== roomId),
  );
}
