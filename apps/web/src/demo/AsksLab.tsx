// Asking one person about a clue on a synthetic room, behind `?demo=asks` in development only (App.tsx):
// the production room (LiveApp's LiveGame), home with `view=home` or a crew's page with `view=crew`, over
// the stand-in for the server in asksRoom.ts. Two tabs of one browser are two people: open `as=greg` in one and `as=leon` in the other.
//
//   as=greg            greg (host), leon, mara, ana, theo or bart in the room; priya, wen, tomasz or noor in
//                      a crew with everybody and not in it
//   view=home|crew     home, with what waits, or a crew's page, where one message says so
//   also=ana           ana has asked in another room too    invite=1   and a crew's invitation waits
//   people=all|here|none|crowd   crews=0   hard=1 (the names a layout has to bear)   role=spectator
//   asked=ana:2D,greg:2D         who has asked about what before the page opens
//   refuse=CANNOT_ASK            every ask is refused: RATE_LIMITED or CANNOT_ASK
//   fresh=1            forget what was asked and written before
//
// `window.asksLab` is the room: `.ask("ana", "2D")` asks the reader, `.call("mara", "2D")` calls the
// room, `.fill("2D")` and `.clear("2D")` write, `.here("leon", true)` brings somebody in.
import { useMemo, useState } from "react";
import { CrewsDeskProvider } from "../crews/desk";
import { CrewsRoute } from "../crews/CrewsRoute";
import { InvitationsProvider } from "../crews/InvitationsProvider";
import type { Headed } from "../crews/InvitationsProvider";
import type { Route } from "../nav";
import { AppShell } from "../ui/AppShell";
import { Home } from "../ui/Home";
import type { GameSummary } from "../ui/homeData";
import { createMockIdentity } from "../identity";
import { LiveGame } from "../LiveApp";
import type { Ready } from "../LiveApp";
import type { WsTransport } from "../net/wsTransport";
import { ASKS_GAME, asksRoom, forgetAsksRoom } from "./asksRoom";
import type { AsksRoom } from "./asksRoom";

const BEARER = {
  getToken: () => Promise.resolve("lab"),
  refresh: () => Promise.resolve(null),
};

/** One room for one address: React asks twice in development. */
let opened: { at: string; room: AsksRoom } | null = null;
function roomFor(params: URLSearchParams): AsksRoom {
  const at = params.toString();
  if (opened?.at === at) return opened.room;
  if (params.get("fresh") === "1") forgetAsksRoom();
  const made = asksRoom({
    as: params.get("as") ?? "greg",
    people: (params.get("people") ?? "all") as "all",
    crews: params.get("crews") !== "0",
    hardNames: params.get("hard") === "1",
    role: params.get("role") as "spectator" | null,
    refuse: params.get("refuse"),
    also: params.get("also"),
    invite: params.get("invite") === "1",
  });
  for (const one of (params.get("asked") ?? "").split(",")) {
    const [by, tag] = one.split(":");
    if (by && tag) made.ask(by, tag);
  }
  // The routes the room asks, answered on this page.
  const network = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    const answer = url.startsWith("/")
      ? made.answer(
          init?.method ?? "GET",
          url,
          typeof init?.body === "string" ? JSON.parse(init.body) : null,
        )
      : null;
    return answer ?? network(input, init);
  };
  (window as unknown as Record<string, unknown>)["asksLab"] = made;
  opened = { at, room: made };
  return made;
}

export default function AsksLab({ params }: { params: URLSearchParams }) {
  const room = useMemo(() => roomFor(params), [params]);
  const identity = useMemo(
    () =>
      createMockIdentity({
        features: ["crews"],
        initialSession: {
          userId: room.selfId,
          displayName: room.selfName,
          isAnonymous: false,
          avatarUrl: null,
          features: ["crews"],
        },
      }),
    [room],
  );
  const [view, setView] = useState<"room" | "home" | "crew">(() => {
    const asked = params.get("view");
    return asked === "home" || asked === "crew" ? asked : "room";
  });
  const [headed, setHeaded] = useState<Headed | undefined>(undefined);
  const role =
    room.store.participants.find((p) => p.userId === room.selfId)?.role ??
    "solver";
  const ready: Ready = useMemo(
    () => ({
      connection: {
        store: room.store,
        transport: {} as WsTransport,
        close: () => {},
      },
      puzzle: room.puzzle,
      role,
      gameId: ASKS_GAME,
      code: "SECONDBR",
      name: "Second Breakfast",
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
      crew: null,
    }),
    [room, role],
  );
  const games = { phase: "ready", data: labGames(room) } as const;
  const route: Route =
    view === "crew"
      ? { kind: "crews", crewId: "lab-1" }
      : view === "home"
        ? { kind: "home" }
        : { kind: "game", gameId: ASKS_GAME };
  const enter = (clue?: Headed): void => {
    setHeaded(clue);
    setView("room");
  };
  const page =
    view === "home" ? (
      <Home
        surface="games"
        apiBase=""
        bearer={BEARER}
        session={identity.getSession()}
        games={games}
        reloadGames={() => {}}
        onOpenGame={() => enter()}
        onNewGame={() => {}}
        onCreate={() => {}}
        onCrew={() => setView("crew")}
        onAllCrews={() => {}}
      />
    ) : (
      <CrewsRoute
        crewId="lab-1"
        laid={false}
        identity={identity}
        onCrew={() => {}}
        onKept={() => {}}
        onLaid={() => {}}
        onRoom={() => enter()}
        onWait={() => Promise.resolve(null)}
        onHome={() => setView("home")}
        onStart={() => {}}
      />
    );
  return (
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
        epoch={view}
        board={view === "room"}
        open={view === "room" ? ASKS_GAME : null}
        rooms={null}
        onRoom={() => enter()}
        onCrew={() => setView("crew")}
        onWait={() => Promise.resolve(null)}
        onAsked={(_, clue) => enter(clue)}
      >
        {view === "room" ? (
          <LiveGame
            ready={ready}
            identity={identity}
            navigate={() =>
              setView(params.get("view") === "crew" ? "crew" : "home")
            }
            inShell={false}
            params={params}
            headed={headed}
          />
        ) : (
          <AppShell
            route={route}
            params={params}
            navigate={(to) =>
              setView(to.startsWith("/crews/") ? "crew" : "home")
            }
            identity={identity}
            games={games}
            reloadGames={() => {}}
          >
            {page}
          </AppShell>
        )}
      </InvitationsProvider>
    </CrewsDeskProvider>
  );
}

/** The reader's rooms: the lab's, if they are in it, and two others. */
function labGames(room: AsksRoom): GameSummary[] {
  const people = room.store.participants.slice(0, 4).map((p) => ({
    userId: p.userId,
    name: p.displayName,
    avatarUrl: p.avatarUrl,
    role: p.role,
  }));
  const game = (
    gameId: string,
    title: string,
    over: Partial<GameSummary> = {},
  ): GameSummary => ({
    gameId,
    name: title,
    role: "solver",
    createdAt: "2026-12-27T16:40:00.000Z",
    createdBy: "greg",
    memberCount: people.length,
    members: people,
    completedAt: null,
    abandonedAt: null,
    lastActivityAt: new Date(Date.now() - 1_800_000).toISOString(),
    puzzle: {
      puzzleId: gameId,
      rows: room.puzzle.rows,
      cols: room.puzzle.cols,
      title,
      mask: room.mask,
    },
    ...over,
  });
  return [
    ...(room.isMember ? [game(ASKS_GAME, "Second Breakfast")] : []),
    game("lab-other", "Slow Burn"),
    game("lab-third", "Friday five"),
  ];
}
