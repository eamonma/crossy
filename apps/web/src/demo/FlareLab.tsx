// Calling the room on a synthetic room, behind `?demo=flare`: the production live room (LiveApp's
// LiveGame) on the real store, fed in memory the frames a session would send (flareRoom.ts). It
// exists so the call button, the line, the marks and the duck (design/solve/FLARE.md) can be seen
// without a room to hand. You are Ivo, a solver.
//
//   open=14          how many clues are still open (default 14, a busy late board)
//   call=Mara:18A    a call from Mara to 18 Across shortly after the page opens
//   join=Sena        and a second caller to the same word a moment later
//   links=1          four other people, and clues that name other clues (design/solve/SALIENCE.md):
//                    28 Across names one entry, 47 Across three, 45 Across the starred ones
//   wide=1           the 21 by 21
//
// `window.flareLab.call("Mara", "18A", at?)` and `.notice(userId, cell, direction)` call the room
// from a script, `.react("Mara", "\u2B50", cell)` throws a sticker; `.sent` lists what this page sent. Theme and reduced motion follow the app's.
// No networking happens here.
import { useEffect, useMemo } from "react";
import { LiveGame } from "../LiveApp";
import type { Ready } from "../LiveApp";
import { createMockIdentity } from "../identity";
import type { WsTransport } from "../net/wsTransport";
import { flareRoom } from "./flareRoom";

export default function FlareLab({ params }: { params: URLSearchParams }) {
  const open = Number(params.get("open") ?? "14");
  const links = params.get("links") === "1";
  const wide = params.get("wide") === "1";
  const room = useMemo(
    () => flareRoom(Number.isFinite(open) && open > 0 ? open : 14, links, wide),
    [open, links, wide],
  );
  const identity = useMemo(
    () =>
      createMockIdentity({
        initialSession: {
          userId: room.selfId,
          displayName: "Ivo",
          isAnonymous: false,
          avatarUrl: null,
        },
      }),
    [room],
  );
  const ready: Ready = useMemo(
    () => ({
      connection: {
        store: room.store,
        transport: {} as WsTransport,
        close: () => {},
      },
      puzzle: room.puzzle,
      role: "solver",
      gameId: "flare-lab",
      code: null,
      name: "Friday five",
      apiBase: "",
      selfId: room.selfId,
      isAnonymous: false,
      members: room.store.participants.map((p) => ({
        userId: p.userId,
        role: p.role,
        joinedAt: new Date(0).toISOString(),
      })),
      puzzleTitle: null,
      puzzleAuthor: null,
      crew: null,
    }),
    [room],
  );

  useEffect(() => {
    (window as unknown as Record<string, unknown>)["flareLab"] = room;
    const timers: number[] = [];
    const call = params.get("call");
    if (call !== null) {
      const [name, tag] = call.split(":");
      if (name !== undefined && tag !== undefined) {
        timers.push(window.setTimeout(() => room.call(name, tag), 700));
        const join = params.get("join");
        if (join !== null)
          timers.push(window.setTimeout(() => room.call(join, tag, 3), 1600));
      }
    }
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [room, params]);

  return (
    <LiveGame
      ready={ready}
      identity={identity}
      navigate={() => {}}
      inShell={false}
      params={params}
    />
  );
}
