// What waits for the reader, for home (design/solve/ASKING.md A20): the rooms the desk has read. A room
// that arrives, or goes, waits for the page to be left alone, as an invitation does (PROTOCOL.md section
// 12d), so nothing moves under a finger.
import { useEffect, useMemo, useRef, useState } from "react";
import type { RefObject } from "react";
import { STILL_MS } from "@crossy/protocol";
import type { AskedRoom } from "@crossy/protocol";
import {
  useAsksOnScreen,
  useInvitationsDesk,
  useInvitationsView,
} from "../crews/InvitationsProvider";
import type { InvitationsDesk } from "../crews/InvitationsProvider";
import { useRoomsNotDismissed } from "./dismissals";

/** `shown` is null while home is being opened. */
export function roomsShown(
  shown: readonly AskedRoom[] | null,
  next: readonly AskedRoom[],
  still: boolean,
): readonly AskedRoom[] {
  if (shown === null || still) return next;
  const now = new Map(next.map((room) => [room.gameId, room]));
  return shown.map((room) => now.get(room.gameId) ?? room);
}

const sameRooms = (a: readonly AskedRoom[], b: readonly AskedRoom[]): boolean =>
  a.length === b.length && a.every((room, i) => room.gameId === b[i]?.gameId);

export interface HomeAsks {
  readonly rooms: readonly AskedRoom[];
  /** Whether a room came while home was open, and so makes its own space. */
  readonly arrived: (gameId: string) => boolean;
  /** Null outside the signed-in app, where there are no rooms. */
  readonly desk: InvitationsDesk | null;
}

const NONE: readonly AskedRoom[] = [];

/** `page` is what scrolls. */
export function useHomeAsks(page: RefObject<HTMLElement | null>): HomeAsks {
  const desk = useInvitationsDesk();
  const { asks } = useInvitationsView(desk);
  const [shown, setShown] = useState<readonly AskedRoom[] | null>(null);
  const pressed = useRef(-Infinity);
  const first = useRef<ReadonlySet<string> | null>(null);
  // What was read for another page may be out of date: the reader has just been in one of the rooms.
  const before = useRef(asks.read);
  const latest = asks.read > before.current ? asks.rooms : null;

  useEffect(() => {
    const press = (): void => {
      pressed.current = performance.now();
    };
    window.addEventListener("pointerdown", press, true);
    window.addEventListener("keydown", press, true);
    return () => {
      window.removeEventListener("pointerdown", press, true);
      window.removeEventListener("keydown", press, true);
    };
  }, []);

  const drawn = useRef<readonly AskedRoom[] | null>(null);
  useEffect(() => {
    if (latest === null) return;
    first.current ??= new Set(latest.map((room) => room.gameId));
    /** Whether nothing is left waiting for the page to be still. */
    const settle = (): boolean => {
      const still =
        (page.current?.scrollTop ?? 0) <= 0 &&
        performance.now() - pressed.current >= STILL_MS;
      drawn.current = roomsShown(drawn.current, latest, still);
      setShown(drawn.current);
      return sameRooms(drawn.current, latest);
    };
    if (settle()) return;
    const timer = setInterval(() => {
      if (settle()) clearInterval(timer);
    }, STILL_MS / 2);
    return () => clearInterval(timer);
  }, [latest, page]);
  // A card goes under the press that dismissed it, and comes back under Undo.
  const left = useRoomsNotDismissed<AskedRoom>();
  const rooms = useMemo(
    () => (shown === null ? null : left(shown)),
    [shown, left],
  );
  useAsksOnScreen(rooms);

  return {
    rooms: rooms ?? NONE,
    arrived: (gameId) => first.current?.has(gameId) === false,
    desk,
  };
}
