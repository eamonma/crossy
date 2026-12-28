// What waits for the reader, for home (design/solve/ASKING.md A18 to A21): `GET /asks` when home comes to
// the front and every half minute while it is looked at (PROTOCOL.md section 12h). A room that arrives, or
// goes, waits for the page to be left alone, as an invitation does (section 12d), so nothing moves under a
// finger.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RefObject } from "react";
import { STILL_MS } from "@crossy/protocol";
import type { AskedRoom, ClueRef } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { toast } from "@/components/ui/sonner";
import { pageMoments } from "../net/moments";
import type { Bearer } from "../net/authedFetch";
import { asksApi } from "./api";
import type { WhyNot } from "./api";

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

/** The clue a room opens on, and whether it was filled in when it was asked about (A19). */
export type Headed = ClueRef & { readonly wasFilled: boolean };

/** Why pressing a card did not open its room (A19). */
const whyNot = ({ why }: WhyNot): string => {
  switch (why) {
    case "ASK_ENDED":
      return Copy.asking.ended;
    case "DENIED":
      return Copy.common.removedByHost;
    case "offline":
      return Copy.common.errors.network;
    default:
      return Copy.common.errors.unknown;
  }
};

export interface HomeAsks {
  readonly rooms: readonly AskedRoom[];
  /** Whether a room came while home was open, and so makes its own space. */
  readonly arrived: (gameId: string) => boolean;
  /** Come into the room, on its newest clue. */
  readonly open: (room: AskedRoom) => Promise<void>;
  readonly mute: (room: AskedRoom, muted: boolean) => void;
}

export function useHomeAsks({
  apiBase,
  bearer,
  page,
  onAsked,
}: {
  apiBase: string;
  bearer: Bearer;
  /** What scrolls. */
  page: RefObject<HTMLElement | null>;
  onAsked: (gameId: string, clue: Headed) => void;
}): HomeAsks {
  const api = useMemo(() => asksApi(apiBase, bearer), [apiBase, bearer]);
  const [shown, setShown] = useState<readonly AskedRoom[] | null>(null);
  const [latest, setLatest] = useState<readonly AskedRoom[] | null>(null);
  const pressed = useRef(-Infinity);
  const first = useRef<ReadonlySet<string> | null>(null);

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

  const read = useRef<() => void>(() => {});
  useEffect(() => {
    let live = true;
    let turn = 0;
    let tag: string | null = null;
    const ask = (): void => {
      const mine = ++turn;
      void api.all(tag).then((answer) => {
        if (!live || mine !== turn || !answer.ok || answer.value === null)
          return;
        tag = answer.value.tag;
        first.current ??= new Set(
          answer.value.asks.rooms.map((room) => room.gameId),
        );
        setLatest(answer.value.asks.rooms);
      });
    };
    read.current = () => {
      tag = null;
      ask();
    };
    ask();
    const stop = pageMoments(ask);
    return () => {
      live = false;
      stop();
    };
  }, [api]);

  const drawn = useRef<readonly AskedRoom[] | null>(null);
  useEffect(() => {
    if (latest === null) return;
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

  const go = useRef(onAsked);
  go.current = onAsked;
  const open = useCallback(
    async (room: AskedRoom): Promise<void> => {
      const answer = await api.join(room.gameId);
      const newest = room.asks[0];
      if (answer.ok && newest !== undefined) {
        const { number, direction } = newest.clue;
        return go.current(room.gameId, {
          number,
          direction,
          wasFilled: newest.wasFilled,
        });
      }
      if (answer.ok) return;
      toast({ id: "ask", tone: "neutral", message: whyNot(answer) });
      read.current();
    },
    [api],
  );
  const mute = useCallback(
    (room: AskedRoom, muted: boolean): void => {
      const put = (to: boolean) =>
        setLatest(
          (was) =>
            was?.map((one) =>
              one.gameId === room.gameId ? { ...one, muted: to } : one,
            ) ?? null,
        );
      put(muted);
      void api.mute(room.gameId, muted).then((answer) => {
        if (!answer.ok) put(!muted);
        if (answer.ok && !muted) return;
        toast({
          id: "mute",
          tone: "neutral",
          message: answer.ok ? Copy.asking.mute.muted : whyNot(answer),
        });
      });
    },
    [api],
  );
  return {
    rooms: shown ?? [],
    arrived: (gameId) => first.current?.has(gameId) === false,
    open,
    mute,
  };
}
