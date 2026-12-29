// The TV's whole life (PROTOCOL.md §12b): pair, keep the seat, read the game with it, connect, and
// go back to pairing when the seat is refused, revoked or expired. A reload with a stored seat goes
// straight to the room. Fakes stand in for storage, the API and the socket.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTvSession } from "./tvSession";
import type { SeatSocketHandlers, TvSession } from "./tvSession";
import { readSeat, SEAT_KEY, writeSeat } from "./seatStorage";

const TOKEN = "z".repeat(43);
const SEAT = { gameId: "g-1", seatId: "s-1", token: TOKEN };
const VIEW = {
  puzzle: { rows: 2, cols: 2, blocks: [] },
  members: [],
  session: { ws: "wss://session.example/games/g-1/ws" },
  name: "Friday",
  inviteCode: "K7MPX4QD",
};

function memory(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  };
}

const json = (status: number, b: unknown) =>
  new Response(JSON.stringify(b), { status });

let storage: Storage;
let viewAnswers: (() => Response)[];
let leaveAnswers: (() => Response | Promise<Response>)[];
let leaveCalls: { url: string; init: RequestInit | undefined }[];
let sockets: {
  url: string;
  token: string;
  on: SeatSocketHandlers;
  connected: number;
  closed: boolean;
}[];
let session: TvSession;

const fetchFn = (url: string, init?: RequestInit) => {
  if (url.endsWith("/screens/self")) {
    leaveCalls.push({ url, init });
    const a = leaveAnswers.shift();
    return a ? Promise.resolve(a()) : Promise.reject(new Error("offline"));
  }
  if (url.endsWith("/games/g-1")) {
    const a = viewAnswers.shift();
    return a ? Promise.resolve(a()) : Promise.reject(new Error("offline"));
  }
  return Promise.reject(new Error(`unexpected ${url}`));
};

function start(ws: string | null = null): void {
  session = createTvSession({
    apiBase: "https://api.example",
    fetch: fetchFn,
    storage,
    wsOverride: ws,
    openSocket: (url, token, on) => {
      const s = { url, token, on, connected: 0, closed: false };
      sockets.push(s);
      return {
        send: () => {},
        connect: () => void (s.connected += 1),
        close: () => void (s.closed = true),
      };
    },
  });
}

const flush = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
};

beforeEach(() => {
  storage = memory();
  viewAnswers = [];
  leaveAnswers = [];
  leaveCalls = [];
  sockets = [];
});
afterEach(() => {
  session?.dispose();
  vi.useRealTimers();
});

describe("the TV's session", () => {
  it("pairs when it has no seat", () => {
    start();
    expect(session.state()).toEqual({ kind: "pairing", lost: false });
  });

  it("goes from a fresh pairing to the room: keep the seat, read the game, then connect", async () => {
    start();
    viewAnswers = [() => json(200, VIEW)];
    session.paired(SEAT);
    expect(readSeat(storage)).toEqual(SEAT);
    expect(session.state().kind).toBe("opening");
    // The socket opens only after the game view, the seat's first use (§12b step 4).
    expect(sockets).toHaveLength(0);
    await flush();
    const s = session.state();
    expect(s.kind).toBe("room");
    if (s.kind !== "room") return;
    expect(s.room.name).toBe("Friday");
    expect(s.room.inviteCode).toBe("K7MPX4QD");
    expect(s.room.puzzle.cols).toBe(2);
    expect(sockets).toHaveLength(1);
    expect(sockets[0]!.url).toBe(VIEW.session.ws);
    expect(sockets[0]!.token).toBe(TOKEN);
    expect(sockets[0]!.connected).toBe(1);
  });

  it("calls a room with no name by its puzzle's title", async () => {
    writeSeat(storage, SEAT);
    viewAnswers = [
      () => json(200, { ...VIEW, name: null, puzzleTitle: "Themeless 12" }),
    ];
    start();
    await flush();
    const s = session.state();
    expect(s.kind === "room" && s.room.name).toBe("Themeless 12");
  });

  it("reconnects a stored seat on reload without a new code", async () => {
    writeSeat(storage, SEAT);
    viewAnswers = [() => json(200, VIEW)];
    start();
    expect(session.state().kind).toBe("opening");
    await flush();
    expect(session.state().kind).toBe("room");
  });

  it("honours the ?ws= override, as the member's page does", async () => {
    writeSeat(storage, SEAT);
    viewAnswers = [() => json(200, VIEW)];
    start("ws://127.0.0.1:9/games/g-1/ws");
    await flush();
    expect(sockets[0]!.url).toBe("ws://127.0.0.1:9/games/g-1/ws");
  });

  it("forgets a seat the API refuses and pairs again, saying the room has gone", async () => {
    writeSeat(storage, SEAT);
    viewAnswers = [() => json(403, { error: "DENIED" })];
    start();
    await flush();
    expect(session.state()).toEqual({ kind: "pairing", lost: true });
    expect(storage.getItem(SEAT_KEY)).toBeNull();
  });

  it("keeps the seat through a failed read and tries again", async () => {
    vi.useFakeTimers();
    writeSeat(storage, SEAT);
    viewAnswers = [() => json(503, {}), () => json(200, VIEW)];
    start();
    await vi.advanceTimersByTimeAsync(0);
    expect(session.state().kind).toBe("opening");
    await vi.advanceTimersByTimeAsync(5_000);
    expect(session.state().kind).toBe("room");
    expect(readSeat(storage)).toEqual(SEAT);
  });

  it("returns to pairing when the socket ends the seat, revoked or expired", async () => {
    writeSeat(storage, SEAT);
    viewAnswers = [() => json(200, VIEW)];
    start();
    await flush();
    sockets[0]!.on.onEnded("forget");
    expect(sockets[0]!.closed).toBe(true);
    expect(session.state()).toEqual({ kind: "pairing", lost: true });
    expect(readSeat(storage)).toBeNull();
  });

  it("says when another screen took over, keeps the seat, and can show the room here again", async () => {
    writeSeat(storage, SEAT);
    viewAnswers = [() => json(200, VIEW)];
    start();
    await flush();
    sockets[0]!.on.onEnded("elsewhere");
    const s = session.state();
    expect(s.kind === "room" && s.elsewhere).toBe(true);
    expect(readSeat(storage)).toEqual(SEAT);
    session.showHere();
    const t = session.state();
    expect(t.kind === "room" && t.elsewhere).toBe(false);
    expect(sockets[0]!.connected).toBe(2);
  });

  it("marks the room idle through 1013 and clears it on the next welcome", async () => {
    writeSeat(storage, SEAT);
    viewAnswers = [() => json(200, VIEW)];
    start();
    await flush();
    sockets[0]!.on.onIdle(true);
    let s = session.state();
    expect(s.kind === "room" && s.idle).toBe(true);
    sockets[0]!.on.onIdle(false);
    s = session.state();
    expect(s.kind === "room" && s.idle).toBe(false);
  });

  it("feeds the room's store from the socket", async () => {
    writeSeat(storage, SEAT);
    viewAnswers = [() => json(200, VIEW)];
    start();
    await flush();
    const s = session.state();
    if (s.kind !== "room") throw new Error("not in the room");
    sockets[0]!.on.onMessage({
      type: "sync",
      board: {
        seq: 1,
        status: "ongoing",
        firstFillAt: null,
        completedAt: null,
        abandonedAt: null,
        cells: Array.from({ length: 4 }, () => ({ v: null, by: null })),
        checkedWrongCells: [],
        checkCount: 0,
        checkVote: null,
        participants: [],
        cursors: [],
        recentCommandIds: [],
        stats: null,
      },
    });
    expect(s.room.store.sync).toBe("live");
    expect(s.room.store.selfUserId).toBeNull();
  });

  it("leaves from the TV (§12b DELETE /screens/self): revokes, forgets the seat, closes the socket and pairs afresh", async () => {
    writeSeat(storage, SEAT);
    viewAnswers = [() => json(200, VIEW)];
    leaveAnswers = [() => new Response(null, { status: 204 })];
    start();
    await flush();
    expect(await session.leave()).toBe(true);
    expect(leaveCalls).toHaveLength(1);
    expect(leaveCalls[0]!.init?.method).toBe("DELETE");
    expect(new Headers(leaveCalls[0]!.init?.headers).get("authorization")).toBe(
      `Seat ${TOKEN}`,
    );
    expect(sockets[0]!.closed).toBe(true);
    expect(readSeat(storage)).toBeNull();
    // The TV chose to leave: a fresh code, not the line saying the room was taken away.
    expect(session.state()).toEqual({ kind: "pairing", lost: false });
  });

  it("does not read its own revocation, arriving on the socket first, as the room taken away", async () => {
    writeSeat(storage, SEAT);
    viewAnswers = [() => json(200, VIEW)];
    let answer: (r: Response) => void = () => {};
    leaveAnswers = [() => new Promise<Response>((r) => (answer = r))];
    start();
    await flush();
    const leaving = session.leave();
    await flush();
    // The session's hint can close the socket DENIED before the DELETE's answer lands.
    sockets[0]!.on.onEnded("forget");
    answer(new Response(null, { status: 204 }));
    expect(await leaving).toBe(true);
    expect(session.state()).toEqual({ kind: "pairing", lost: false });
  });

  it("keeps the room and the seat when the leave fails, so it can be tried again", async () => {
    writeSeat(storage, SEAT);
    viewAnswers = [() => json(200, VIEW)];
    leaveAnswers = [() => json(503, {})];
    start();
    await flush();
    expect(await session.leave()).toBe(false);
    expect(session.state().kind).toBe("room");
    expect(sockets[0]!.closed).toBe(false);
    expect(readSeat(storage)).toEqual(SEAT);
  });

  it("returns to pairing, the room gone, when a member disconnected it while its own leave failed", async () => {
    writeSeat(storage, SEAT);
    viewAnswers = [() => json(200, VIEW)];
    let answer: (r: Response) => void = () => {};
    leaveAnswers = [() => new Promise<Response>((r) => (answer = r))];
    start();
    await flush();
    const leaving = session.leave();
    await flush();
    sockets[0]!.on.onEnded("forget");
    answer(json(503, {}));
    expect(await leaving).toBe(false);
    expect(session.state()).toEqual({ kind: "pairing", lost: true });
    expect(readSeat(storage)).toBeNull();
  });

  it("does nothing outside a room", async () => {
    start();
    expect(await session.leave()).toBe(false);
    expect(leaveCalls).toHaveLength(0);
  });
});
