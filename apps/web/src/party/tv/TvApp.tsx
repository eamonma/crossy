// The TV, on its own origin (`tv.crossy.party`) or at `/tv` on any host: the whole app there and
// nothing else (PROTOCOL.md §12b). It holds no person's credential and never reads one, even in a
// browser where someone is signed in to Crossy (docs/security/screen-seat-threat-model.md): the
// entry routes here before the identity is built.
//
// Unpaired, it shows a code until a member types it into Show on a TV inside the room; paired, it
// is the room's TV, the live TV of party/tv driven by the seat's stream, and once the room is
// solved and someone presses play, it screens the replay with the room. Take the room off this TV,
// in its row of controls (Footlights.tsx), takes the room off it and shows a new code.
//
// `?api=` and `?ws=` override the API base and the session's socket, for development and the
// end-to-end suite, as on a member's page.
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { Copy } from "@crossy/copy/web";
import type { AppConfig } from "../../config/config";
import { useReducedMotion } from "../../ui/settings/useReducedMotion";
import { createPairing } from "./pairing";
import type { PairingLoop, PairingView } from "./pairing";
import { PairingScreen } from "./PairingScreen";
import { BoardArtProvider } from "../../art/BoardArt";
import { EndingProvider } from "../../art/ending/EndingProvider";
import { PartyTv } from "./PartyTv";
import { createTvSession } from "./tvSession";
import type { TvRoom, TvSession } from "./tvSession";
import { useScreening } from "./useScreening";

// The TV's REST is unauthenticated (pairing) or carries the seat's credential, which has no
// refresh: the authedFetch seam's one refresh-and-retry is a member's (INV-11) and never applies.
const browserFetch = (input: string, init?: RequestInit) =>
  globalThis.fetch(input, init);
const NONE = (): (() => void) => () => {};

export function TvApp({ config }: { config: AppConfig }) {
  const { apiBase, ws } = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return {
      apiBase: params.get("api") ?? config.apiBase,
      ws: params.get("ws"),
    };
  }, [config]);

  // Built in an effect, so a development double mount never leaves a disposed session behind.
  const [session, setSession] = useState<TvSession | null>(null);
  useEffect(() => {
    const s = createTvSession({
      apiBase,
      fetch: browserFetch,
      storage: window.localStorage,
      wsOverride: ws,
    });
    setSession(s);
    return () => s.dispose();
  }, [apiBase, ws]);
  const state = useSyncExternalStore(
    session?.subscribe ?? NONE,
    () => session?.state() ?? null,
    () => null,
  );

  if (session === null || state === null)
    return <PairingScreen shown={{ kind: "asking" }} lost={false} />;
  if (state.kind === "pairing")
    return <Pairing apiBase={apiBase} session={session} lost={state.lost} />;
  if (state.kind === "opening")
    return <PairingScreen shown={{ kind: "opening" }} lost={false} />;
  return (
    <TvRoomView
      room={state.room}
      idle={state.idle}
      elsewhere={state.elsewhere}
      onShowHere={session.showHere}
      onLeave={session.leave}
    />
  );
}

/** The pairing loop for as long as the screen shows a code. */
const ASKING: PairingView = { kind: "asking" };

function Pairing({
  apiBase,
  session,
  lost,
}: {
  apiBase: string;
  session: TvSession;
  lost: boolean;
}) {
  const [loop, setLoop] = useState<PairingLoop | null>(null);
  useEffect(() => {
    const l = createPairing({
      apiBase,
      fetch: browserFetch,
      onPaired: (seat) => session.paired(seat),
    });
    setLoop(l);
    return () => l.dispose();
  }, [apiBase, session]);
  const view: PairingView = useSyncExternalStore(
    loop?.subscribe ?? NONE,
    () => loop?.view() ?? ASKING,
    () => ASKING,
  );
  return (
    <PairingScreen
      shown={view.kind === "paired" ? { kind: "opening" } : view}
      lost={lost}
    />
  );
}

function TvRoomView({
  room,
  idle,
  elsewhere,
  onShowHere,
  onLeave,
}: {
  room: TvRoom;
  idle: boolean;
  elsewhere: boolean;
  onShowHere: () => void;
  onLeave: () => Promise<boolean>;
}) {
  const { store } = room;
  const version = useSyncExternalStore(
    store.subscribe,
    store.getVersion,
    store.getVersion,
  );
  void version;
  const reduced = useReducedMotion();
  const members = useCallback(
    () =>
      store.participants.map((p) => ({
        userId: p.userId,
        name: p.displayName,
        color: p.color,
      })),
    [store],
  );
  const screening = useScreening({
    source: room,
    store,
    puzzle: room.puzzle,
    members,
    completed: store.status === "completed",
    reduced,
  });

  const ofRoom = (leaf: string) =>
    room.fetch(`${room.apiBase}/games/${room.gameId}/${leaf}`);
  const picture = (hash: string) => ofRoom(`pictures/${hash}`);
  return (
    <BoardArtProvider puzzle={room.puzzle} read={picture}>
      <EndingProvider
        key={room.gameId}
        ask={() => ofRoom("ending")}
        read={picture}
        grid={room.puzzle}
      >
        <PartyTv
          store={store}
          puzzle={room.puzzle}
          gameId={room.gameId}
          code={room.inviteCode}
          name={room.name}
          screening={screening}
          note={idle ? Copy.party.idle : null}
          onLeaveTv={onLeave}
        />
        {elsewhere && (
          <div className="tv-elsewhere" role="status">
            <p>{Copy.party.elsewhere}</p>
            <button type="button" className="tv-show-here" onClick={onShowHere}>
              {Copy.party.showHere}
            </button>
          </div>
        )}
      </EndingProvider>
    </BoardArtProvider>
  );
}
