// The seat's socket (PROTOCOL.md §2, §12b): `hello {seat}` first, the seat's stream decoded, and each
// way a seat's socket ends read the way the protocol says a TV reads it. A fake socket and fake
// timers stand in for the browser.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Board, ServerMessage } from "@crossy/protocol";
import {
  SEAT_EVICTED_CLOSE_CODE,
  SEAT_IDLE_CLOSE_CODE,
  SEAT_IDLE_RETRY_MS,
} from "@crossy/protocol";
import { SeatTransport } from "./seatTransport";
import type { SeatEnd } from "./seatTransport";

class FakeSocket {
  onopen: (() => void) | null = null;
  onmessage: ((e: MessageEvent) => void) | null = null;
  onclose: ((e: CloseEvent) => void) | null = null;
  readyState = 0;
  readonly sent: unknown[] = [];
  constructor(readonly url: string) {}
  send(data: string): void {
    this.sent.push(JSON.parse(data));
  }
  close(code = 1000): void {
    this.end(code);
  }
  open(): void {
    this.readyState = 1;
    this.onopen?.();
  }
  frame(o: unknown): void {
    this.onmessage?.({ data: JSON.stringify(o) } as MessageEvent);
  }
  end(code: number): void {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.onclose?.({ code, reason: "", wasClean: true } as CloseEvent);
  }
}

const TOKEN = "q".repeat(43);
const URL = "wss://session.example/games/g-1/ws";
const BOARD: Board = {
  seq: 3,
  status: "ongoing",
  firstFillAt: null,
  completedAt: null,
  abandonedAt: null,
  cells: [],
  checkedWrongCells: [],
  checkCount: 0,
  checkVote: null,
  participants: [],
  cursors: [],
  recentCommandIds: [],
  stats: null,
};

let sockets: FakeSocket[];
let got: ServerMessage[];
let lost: number;
let ended: SeatEnd[];
let idle: boolean[];
let t: SeatTransport;

beforeEach(() => {
  vi.useFakeTimers();
  sockets = [];
  got = [];
  lost = 0;
  ended = [];
  idle = [];
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  t = new SeatTransport({
    url: URL,
    token: TOKEN,
    onMessage: (m) => got.push(m),
    onConnectionLost: () => (lost += 1),
    onEnded: (e) => ended.push(e),
    onIdle: (on) => idle.push(on),
    createSocket: (u) => {
      const s = new FakeSocket(u);
      sockets.push(s);
      return s as unknown as WebSocket;
    },
    random: () => 0,
  });
  t.connect();
});

afterEach(() => {
  t.close();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const last = () => sockets[sockets.length - 1]!;

describe("the seat's socket", () => {
  it("says hello with the seat, never a token, and never in the URL", () => {
    last().open();
    expect(last().url).toBe(URL);
    expect(last().url).not.toContain(TOKEN);
    expect(last().sent[0]).toEqual({
      type: "hello",
      protocolVersion: 1,
      seat: TOKEN,
    });
  });

  it("hands the seat's welcome to the store as a snapshot, and passes the stream through", () => {
    last().open();
    last().frame({
      type: "welcome",
      protocolVersion: 1,
      self: { kind: "screen", seatId: "s-1" },
      board: BOARD,
    });
    last().frame({ type: "screens", count: 1 });
    expect(got[0]).toMatchObject({ type: "sync", board: { seq: 3 } });
    expect(got[1]).toEqual({ type: "screens", count: 1 });
  });

  it("drops a frame it cannot decode", () => {
    last().open();
    last().frame({ type: "welcome", self: { userId: "u" }, board: BOARD });
    expect(got).toEqual([]);
  });

  it("heartbeats every 15 s while open", () => {
    last().open();
    vi.advanceTimersByTime(15_000);
    expect(last().sent).toContainEqual({ type: "heartbeat" });
  });

  it("waits for a welcome that is 20 seconds in coming, on the socket it has", () => {
    last().open();
    vi.advanceTimersByTime(20_000);
    expect(sockets).toHaveLength(1);
    expect(last().readyState).toBe(1);
    last().frame({
      type: "welcome",
      protocolVersion: 1,
      self: { kind: "screen", seatId: "s-1" },
      board: BOARD,
    });
    expect(got).toHaveLength(1);
    expect([lost, ended, idle]).toEqual([0, [], []]);
  });

  it("sends a cue it is handed, and nothing while closed", () => {
    const cue = {
      type: "movePlayback" as const,
      fp: "3-0000abcd",
      row: 2,
      state: "playing" as const,
      via: "cue" as const,
      since: 1,
      nonce: "n1",
    };
    t.send(cue);
    expect(last().sent).toEqual([]);
    last().open();
    t.send(cue);
    expect(last().sent).toContainEqual(cue);
  });

  it("forgets the seat after a fatal error, revoked or expired, and does not reconnect", () => {
    for (const code of ["DENIED", "UNAUTHORIZED", "NOT_PARTICIPANT"]) {
      ended = [];
      t.close();
      t.connect();
      last().open();
      last().frame({ type: "error", code, message: "", fatal: true });
      last().end(1008);
      vi.advanceTimersByTime(120_000);
      expect(ended).toEqual(["forget"]);
    }
    const opened = sockets.length;
    vi.advanceTimersByTime(120_000);
    expect(sockets.length).toBe(opened);
  });

  it("keeps the seat through 1013 and says hello again after 60 s", () => {
    last().open();
    last().end(SEAT_IDLE_CLOSE_CODE);
    expect(idle).toEqual([true]);
    expect(ended).toEqual([]);
    const before = sockets.length;
    vi.advanceTimersByTime(SEAT_IDLE_RETRY_MS - 1);
    expect(sockets.length).toBe(before);
    vi.advanceTimersByTime(1);
    expect(sockets.length).toBe(before + 1);
    last().open();
    last().frame({
      type: "welcome",
      protocolVersion: 1,
      self: { kind: "screen", seatId: "s-1" },
      board: BOARD,
    });
    expect(idle).toEqual([true, false]);
  });

  it("stops on 4001, opened elsewhere, and keeps the seat", () => {
    last().open();
    last().end(SEAT_EVICTED_CLOSE_CODE);
    expect(ended).toEqual(["elsewhere"]);
    const before = sockets.length;
    vi.advanceTimersByTime(120_000);
    expect(sockets.length).toBe(before);
  });

  it("reconnects after an ordinary drop, as a member's socket does", () => {
    last().open();
    last().end(1006);
    expect(lost).toBe(1);
    expect(ended).toEqual([]);
    vi.advanceTimersByTime(0);
    expect(sockets.length).toBe(2);
  });
});
