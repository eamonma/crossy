// Stepping back from the board on a synthetic room, behind `?demo=around`: the production live room
// (LiveApp's LiveGame) with everyone round the board (around/), so each state can be seen and measured
// without a dozen friends to hand.
//
//   n=4  size=15  photos=all|some|none  crew=none|some|full|less|<how many>
//   away=1  watch=1  solved=1  host=1  empty=1  hard=1
//   opens=1    open as a room does
//   room=four  one of the endgame's rooms, solved, with its titles and what everyone was like
//   shell=1    signed in with crews, so a finish offers the next puzzle; asks=1 it is somebody else's already
//   late=700  the answer about free colours takes so many milliseconds
//   step=300   the others move every so many milliseconds, and type with types=1
//
// `window.aroundLab` is the room (aroundRoom.ts). No networking happens here.
import { useEffect, useMemo } from "react";
import { LiveGame } from "../LiveApp";
import type { Ready } from "../LiveApp";
import { createMockIdentity } from "../identity";
import type { WsTransport } from "../net/wsTransport";
import { CrewsDeskProvider } from "../crews/desk";
import { InvitationsProvider } from "../crews/InvitationsProvider";
import { aroundRoom } from "./aroundRoom";
import type { AroundOptions } from "./aroundRoom";

const crewOf = (asked: string | null): AroundOptions["crew"] =>
  Number(asked) > 0
    ? Number(asked)
    : ((asked ?? "some") as AroundOptions["crew"]);

const optionsOf = (params: URLSearchParams): AroundOptions => {
  const on = (name: string): boolean => params.get(name) === "1";
  const size = Number(params.get("size") ?? "15");
  return {
    people: Math.min(20, Math.max(1, Number(params.get("n") ?? "4"))),
    size: size === 5 || size === 21 ? size : 15,
    photos: (params.get("photos") ?? "some") as AroundOptions["photos"],
    crew: crewOf(params.get("crew")),
    away: on("away"),
    watching: on("watch"),
    solved: on("solved"),
    host: on("host"),
    empty: on("empty"),
    hardNames: on("hard"),
    room: params.get("room"),
    asks: on("asks"),
  };
};

const BEARER = {
  getToken: () => Promise.resolve("lab"),
  refresh: () => Promise.resolve(null),
};

export default function AroundLab({ params }: { params: URLSearchParams }) {
  const room = useMemo(() => {
    const made = aroundRoom(optionsOf(params));
    // The routes the room asks, answered on this page.
    const network = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      const answer = /^\/(games\/around\/|crews$|invitations$)/.test(url)
        ? made.answer(
            init?.method ?? "GET",
            url,
            typeof init?.body === "string" ? JSON.parse(init.body) : null,
          )
        : null;
      if (url.endsWith("/colour"))
        await new Promise((done) =>
          setTimeout(done, Number(params.get("late") ?? "0")),
        );
      return answer ?? network(input, init);
    };
    return made;
  }, [params]);
  const identity = useMemo(
    () =>
      createMockIdentity({
        features: ["crews"],
        initialSession: {
          userId: room.selfId,
          displayName: "Mara",
          isAnonymous: false,
          avatarUrl: null,
          features: ["crews"],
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
      role: room.store.participants[0]!.role,
      gameId: "around",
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
      puzzleTitle: "Second Breakfast",
      puzzleAuthor: null,
      crew: room.crew && { ...room.crew, canRemovePuzzle: false },
    }),
    [room],
  );
  useEffect(() => {
    (window as unknown as Record<string, unknown>)["aroundLab"] = room;
    const every = Number(params.get("step") ?? "0");
    if (!(every > 0)) return;
    const timer = window.setInterval(
      () => room.step(params.get("types") === "1"),
      every,
    );
    return () => window.clearInterval(timer);
  }, [room, params]);
  const shell = params.get("shell") === "1";
  const game = (
    <LiveGame
      ready={ready}
      identity={identity}
      navigate={(to) => console.info("open", to)}
      inShell={shell}
      params={params}
      opens={params.get("opens") === "1"}
    />
  );
  return shell ? (
    <CrewsDeskProvider
      identity={identity}
      apiBase=""
      bearer={BEARER}
      epoch="lab"
    >
      <InvitationsProvider
        you={room.selfId}
        guest={false}
        apiBase=""
        bearer={BEARER}
        open="around"
        rooms={null}
        onAsked={() => {}}
        epoch="lab"
        board
        onRoom={() => {}}
        onCrew={() => {}}
        onWait={() => Promise.resolve(null)}
      >
        <div className="h-dvh md:pl-3">{game}</div>
      </InvitationsProvider>
    </CrewsDeskProvider>
  ) : (
    game
  );
}
