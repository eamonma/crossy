// Slop's pages, loaded only when one is opened (App.tsx): asking, the page behind a waiting room's link,
// and the waiting room.
import { useMemo } from "react";
import type { AppConfig } from "../config/config";
import type { Identity } from "../identity";
import type { Bearer } from "../net/authedFetch";
import { AskPage } from "./AskPage";
import { slopApi } from "./api";
import type { Arrival } from "./arrival";
import { remember } from "./lately";
import { LinkPage } from "./LinkPage";
import { WaitingRoom } from "./WaitingRoom";
import "./slop.css";
import "./looks/looks.css";

export default function SlopPages({
  at,
  identity,
  config,
  apiBase,
  bearer,
  asked,
  onRoom,
  onGame,
  onArrive,
  onMoved,
  onHome,
}: {
  at:
    /** `crewId`: the crew whose page led here. */
    | { readonly page: "ask"; readonly crewId: string | null }
    | { readonly page: "link"; readonly token: string }
    | { readonly page: "wait"; readonly roomId: string };
  identity: Identity;
  config: AppConfig;
  apiBase: string;
  bearer: Bearer;
  /** A look by name, for whoever has Slop (`?look=`). */
  asked: string | null;
  /** To a waiting room's address. */
  onRoom: (token: string) => void;
  /** To a game that is already on. */
  onGame: (gameId: string) => void;
  /** The waiting room became a game. */
  onArrive: (arrival: Arrival) => void;
  /** This browser came into a waiting room or is out of one: which page this address is has changed. */
  onMoved: () => void;
  onHome: () => void;
}) {
  const api = useMemo(() => slopApi(apiBase, bearer), [apiBase, bearer]);
  const session = identity.getSession();
  if (at.page === "link")
    return (
      <LinkPage
        // A link opened over another is another page.
        key={at.token}
        token={at.token}
        api={api}
        apiBase={apiBase}
        bearer={bearer}
        identity={identity}
        config={config}
        onWait={(roomId) => {
          if (session === null) return;
          remember(session.userId, { roomId, token: at.token, mine: false });
          onMoved();
        }}
        onGame={onGame}
        onHome={onHome}
      />
    );
  if (session === null) return null;
  return at.page === "ask" ? (
    <AskPage
      api={api}
      you={session.userId}
      from={at.crewId}
      onRoom={onRoom}
      onLeave={onHome}
    />
  ) : (
    <WaitingRoom
      key={at.roomId}
      api={api}
      roomId={at.roomId}
      you={session.userId}
      guest={session.isAnonymous}
      identity={identity}
      turnstileSiteKey={config.turnstileSiteKey}
      asked={asked}
      onGame={onArrive}
      onGone={onMoved}
      onLeave={onHome}
    />
  );
}
