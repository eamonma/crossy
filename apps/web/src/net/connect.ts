// Dev-mode connect path: wire a GameStore to a real session-service socket. Nothing
// in the test suite requires this; end-to-end against apps/session is Wave 2.2's
// exit gate. The demo boards run on the fake session (src/demo) instead.
import type { ErrorCode, Participant } from "@crossy/protocol";
import type { Ending } from "../domain/ending";
import { GameStore } from "../store/gameStore";
import { WsTransport } from "./wsTransport";

export interface GameConnection {
  store: GameStore;
  transport: WsTransport;
  /** Deliberate teardown: closes the socket with no reconnect. */
  close: () => void;
}

export function connectToGame(options: {
  url: string;
  /** Resolve a fresh token before each hello (reconnects included); null means signed
   * out. The real path passes identity.getAccessToken; the ?token= override passes a
   * provider that returns the fixed dogfood/smoke string. */
  getToken: () => Promise<string | null>;
  /** The room will not have this person, and the connection has stopped trying. */
  onRefused: (code: ErrorCode) => void;
  /** The room is over, as far as is known before the socket answers. */
  ending?: Ending | null;
  /** And who is who in it, where that is known as well. */
  people?: readonly Participant[] | null;
}): GameConnection {
  let storeRef: GameStore | null = null;
  const transport = new WsTransport({
    url: options.url,
    getToken: options.getToken,
    onMessage: (message) => storeRef?.receive(message),
    onConnectionLost: () => storeRef?.connectionLost(),
    onRefused: options.onRefused,
  });
  const store = new GameStore({ transport });
  storeRef = store;
  if (options.ending) store.seedEnding(options.ending, options.people);
  transport.connect();
  return { store, transport, close: () => transport.close() };
}
