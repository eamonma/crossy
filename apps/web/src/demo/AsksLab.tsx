// Asking one person about a clue on a synthetic room, behind `?demo=asks` in development only (App.tsx):
// the production room (LiveApp's LiveGame), or home with `view=home`, over the stand-in for the server in
// asksRoom.ts. Two tabs of one browser are two people: open `as=greg` in one and `as=leon` in the other.
//
//   as=greg            greg (host), leon, mara, ana, theo or bart in the room; priya, wen, tomasz or noor in
//                      a crew with everybody and not in it
//   view=home          home, with what waits
//   people=all|here|none|crowd   crews=0   hard=1 (the names a layout has to bear)   role=spectator
//   asked=ana:2D,greg:2D         who has asked about what before the page opens
//   refuse=CLUE_FILLED           every ask is refused: RATE_LIMITED, CANNOT_ASK, CLUE_FILLED
//   fresh=1            forget what was asked and written before
//
// `window.asksLab` is the room: `.ask("ana", "2D")` asks the reader, `.call("mara", "2D")` calls the
// room, `.fill("2D")` and `.clear("2D")` write, `.here("leon", true)` brings somebody in.
import { useMemo, useState } from "react";
import { Toaster } from "@/components/ui/sonner";
import { SidebarProvider } from "@/components/ui/sidebar";
import { CrewsDeskProvider } from "../crews/desk";
import type { Clue } from "../domain/types";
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
  const [home] = useState(params.get("view") === "home");
  void home;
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
  return (
    <CrewsDeskProvider
      identity={identity}
      apiBase=""
      bearer={BEARER}
      epoch="lab"
    >
      <LiveGame
        ready={ready}
        identity={identity}
        navigate={() => {}}
        inShell={false}
        params={params}
      />
    </CrewsDeskProvider>
  );
}
void Toaster;
void SidebarProvider;
export type { Clue };
