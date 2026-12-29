// The TV's whole life (PROTOCOL.md §12b), one screen at a time:
//
//   pairing   no seat: the pairing screen shows a code until a member redeems it from the room
//   opening   a seat: read the game with it (its first use), then open the socket
//   room      the room's store, fed by the seat's socket, and the live TV over it
//
// The seat is kept in localStorage, so a reload goes straight to opening. Any refusal that names the
// seat (the game view's 401, 403 or 404, or a fatal error on the socket: revoked, expired, another
// room's) forgets it and returns to pairing, saying the room has gone. A read that fails for any
// other reason keeps the seat and tries again. On 1013 the room is idle (no member for a while):
// the TV keeps showing the last board; on 4001 another screen of this seat took over, and the TV
// waits to be asked to show the room here again.
//
// The TV can also leave on its own (`DELETE /screens/self`): once the API agrees, it forgets the seat
// and pairs afresh, without the line saying the room was taken away. Its own revocation may reach
// the socket first as a fatal error; while a leave is in flight that is held, and read as the room
// gone only if the leave then fails.
import type { ClientMessage, ServerMessage } from "@crossy/protocol";
import { puzzleOfView } from "../../domain/puzzleView";
import { roomName } from "../../domain/roomName";
import type { Puzzle } from "../../domain/types";
import { GameStore } from "../../store/gameStore";
import { fetchSeatView, leaveSeat, seatFetch } from "./seatApi";
import type { Fetch } from "./seatApi";
import { forgetSeat, readSeat, writeSeat } from "./seatStorage";
import type { StoredSeat } from "./seatStorage";
import { SeatTransport } from "./seatTransport";
import type { SeatEnd } from "./seatTransport";

/** The room as the TV holds it. */
export interface TvRoom {
  readonly gameId: string;
  readonly seatId: string;
  readonly store: GameStore;
  readonly puzzle: Puzzle;
  readonly name: string | null;
  /** The room's invite code, for the lobby's QR; null once the room is underway (§12b). */
  readonly inviteCode: string | null;
  readonly apiBase: string;
  /** A fetch carrying the seat's credential, for the seat's other reads. */
  readonly fetch: Fetch;
}

export type TvState =
  | { readonly kind: "pairing"; readonly lost: boolean }
  | { readonly kind: "opening" }
  | {
      readonly kind: "room";
      readonly room: TvRoom;
      readonly idle: boolean;
      readonly elsewhere: boolean;
    };

export interface SeatSocketHandlers {
  onMessage(message: ServerMessage): void;
  onConnectionLost(): void;
  onEnded(end: SeatEnd): void;
  onIdle(waiting: boolean): void;
}

export interface SeatSocket {
  send(message: ClientMessage): void;
  connect(): void;
  close(): void;
}

export interface TvSession {
  state(): TvState;
  subscribe(listener: () => void): () => void;
  /** The pairing loop collected a seat. */
  paired(seat: StoredSeat): void;
  /** After another screen took over: show the room on this one again. */
  showHere(): void;
  /** Take the room off this TV: revoke the seat, forget it, pair afresh. False if it did not. */
  leave(): Promise<boolean>;
  dispose(): void;
}

/** Waits before reading the game again after a read that kept the seat. */
const RETRY_MS = [5_000, 10_000, 30_000, 60_000] as const;

export function createTvSession(deps: {
  apiBase: string;
  fetch: Fetch;
  storage: Storage;
  /** The `?ws=` override (development and the end-to-end suite), else the view's own. */
  wsOverride?: string | null;
  openSocket?: (
    url: string,
    token: string,
    on: SeatSocketHandlers,
  ) => SeatSocket;
}): TvSession {
  const openSocket =
    deps.openSocket ??
    ((url, token, on) => new SeatTransport({ url, token, ...on }));
  const listeners = new Set<() => void>();
  let state: TvState = { kind: "pairing", lost: false };
  let socket: SeatSocket | null = null;
  let retry: ReturnType<typeof setTimeout> | null = null;
  let misses = 0;
  let generation = 0;
  let disposed = false;
  /** The seat the room is open on; the leave revokes it. */
  let current: StoredSeat | null = null;
  /** A leave in flight, and whether the socket ended the seat while it was. */
  let leaving: { ended: boolean } | null = null;

  const set = (next: TvState) => {
    state = next;
    for (const fn of [...listeners]) fn();
  };

  const closeSocket = () => {
    socket?.close();
    socket = null;
  };

  const lose = (lost = true) => {
    generation += 1;
    if (retry !== null) clearTimeout(retry);
    retry = null;
    closeSocket();
    forgetSeat(deps.storage);
    set({ kind: "pairing", lost });
  };

  const patchRoom = (p: { idle?: boolean; elsewhere?: boolean }) => {
    if (state.kind === "room") set({ ...state, ...p });
  };

  const open = async (seat: StoredSeat): Promise<void> => {
    const mine = ++generation;
    set({ kind: "opening" });
    const read = await fetchSeatView(deps.apiBase, seat, deps.fetch);
    if (disposed || mine !== generation) return;
    if (!read.ok) {
      if (read.forget) return lose();
      const wait = RETRY_MS[Math.min(misses, RETRY_MS.length - 1)] ?? 60_000;
      misses += 1;
      retry = setTimeout(() => {
        retry = null;
        void open(seat);
      }, wait);
      return;
    }
    misses = 0;
    current = seat;
    const { view } = read;
    let store: GameStore | null = null;
    const s = openSocket(deps.wsOverride ?? view.session.ws, seat.token, {
      onMessage: (m) => store?.receive(m),
      onConnectionLost: () => store?.connectionLost(),
      onEnded: (end) => {
        if (mine !== generation) return;
        if (end === "forget" && leaving !== null) leaving.ended = true;
        else if (end === "forget") lose();
        else patchRoom({ elsewhere: true });
      },
      onIdle: (waiting) => {
        if (mine === generation) patchRoom({ idle: waiting });
      },
    });
    store = new GameStore({ transport: s });
    socket = s;
    set({
      kind: "room",
      idle: false,
      elsewhere: false,
      room: {
        gameId: seat.gameId,
        seatId: seat.seatId,
        store,
        puzzle: puzzleOfView(view.puzzle),
        name: roomName(view.name, view.puzzleTitle),
        inviteCode: view.inviteCode ?? null,
        apiBase: deps.apiBase,
        fetch: seatFetch(seat.token, deps.fetch),
      },
    });
    s.connect();
  };

  const stored = readSeat(deps.storage);
  if (stored !== null) void open(stored);

  return {
    state: () => state,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    paired(seat) {
      writeSeat(deps.storage, seat);
      void open(seat);
    },
    showHere() {
      if (state.kind !== "room" || !state.elsewhere || socket === null) return;
      patchRoom({ elsewhere: false });
      socket.connect();
    },
    async leave() {
      if (state.kind !== "room" || leaving !== null || current === null)
        return false;
      const mine = generation;
      const flight = { ended: false };
      leaving = flight;
      const result = await leaveSeat(deps.apiBase, current.token, deps.fetch);
      leaving = null;
      if (disposed || mine !== generation) return result === "left";
      if (result === "left") lose(false);
      else if (flight.ended) lose();
      return result === "left";
    },
    dispose() {
      disposed = true;
      generation += 1;
      if (retry !== null) clearTimeout(retry);
      closeSocket();
      listeners.clear();
    },
  };
}
