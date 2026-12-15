// The header's join blink: when another person joins the room, the header mark opens his eyes,
// blinks once and closes (the owner's ruling of 2026-12-14). Only a real join: never you, never a
// friend's reconnect, never the roster a snapshot brings; joins close together make one blink;
// nothing under Reduce Motion or in a hidden tab.
import { describe, expect, it } from "vitest";
import type { Board } from "@crossy/protocol";
import { GameStore } from "../store/gameStore";
import {
  COALESCE_MS,
  JoinWatch,
  RECONNECT_MS,
  createHeaderBlink,
} from "./joinBlink";

const on = (userId: string) => ({ kind: "connected" as const, userId });
const off = (userId: string) => ({ kind: "disconnected" as const, userId });
const at = (ms: number, quiet = false) => ({ self: "me", at: ms, quiet });

describe("whether a presence notice blinks the header mark", () => {
  it("another person joining blinks him", () => {
    const w = new JoinWatch();
    expect(w.see(on("ana"), at(0))).toBe(true);
  });

  it("never for you", () => {
    const w = new JoinWatch();
    expect(w.see(on("me"), at(0))).toBe(false);
  });

  it("never for a friend's reconnect: a drop shorter than the reconnect window", () => {
    const w = new JoinWatch();
    expect(w.see(on("ana"), at(0))).toBe(true);
    expect(w.see(off("ana"), at(10_000))).toBe(false);
    expect(w.see(on("ana"), at(10_000 + 3_000))).toBe(false);
    // Gone longer than the window, coming back is an arrival.
    expect(w.see(off("ana"), at(60_000))).toBe(false);
    expect(w.see(on("ana"), at(60_000 + RECONNECT_MS + 1))).toBe(true);
  });

  it("someone already on the roster before you came, connecting now, is a join", () => {
    const w = new JoinWatch();
    expect(w.see(on("ben"), at(120_000))).toBe(true);
  });

  it("joins that land close together make one blink", () => {
    const w = new JoinWatch();
    expect(w.see(on("ana"), at(0))).toBe(true);
    expect(w.see(on("ben"), at(800))).toBe(false);
    expect(w.see(on("cal"), at(800 + COALESCE_MS - 1))).toBe(false);
    // A join well after the last one is its own blink.
    expect(w.see(on("dee"), at(800 + 2 * COALESCE_MS))).toBe(true);
  });

  it("nothing under Reduce Motion or in a hidden tab", () => {
    const w = new JoinWatch();
    expect(w.see(on("ana"), at(0, true))).toBe(false);
  });

  it("a friend's reconnect never opens a window that swallows a real join", () => {
    const w = new JoinWatch();
    w.see(off("ana"), at(0));
    expect(w.see(on("ana"), at(1_000))).toBe(false);
    expect(w.see(on("ben"), at(1_500))).toBe(true);
  });
});

function board(participants: Board["participants"] = []): Board {
  return {
    seq: 0,
    status: "ongoing",
    firstFillAt: null,
    completedAt: null,
    abandonedAt: null,
    cells: Array.from({ length: 4 }, () => ({ v: null, by: null })),
    checkedWrongCells: [],
    checkCount: 0,
    participants,
    cursors: [],
    recentCommandIds: [],
    stats: null,
  };
}

const person = (userId: string) => ({
  userId,
  displayName: userId,
  avatarUrl: null,
  color: "#3e63dd",
  role: "solver" as const,
});

describe("the join blink over a real store", () => {
  it("the initial roster and your own reconnect blink nothing; a real join blinks once", () => {
    const store = new GameStore({ transport: { send: () => {} } });
    const w = new JoinWatch();
    let clock = 0;
    let blinks = 0;
    store.subscribePresence((p) => {
      if (w.see(p, { self: store.selfUserId, at: clock, quiet: false }))
        blinks += 1;
    });
    // The first welcome: two friends already here.
    store.receive({
      type: "welcome",
      protocolVersion: 1,
      self: { userId: "me", role: "solver" },
      board: board([
        { ...person("ana"), connected: true },
        { ...person("ben"), connected: true },
      ]),
    });
    expect(blinks).toBe(0);
    // A friend joins.
    clock = 5_000;
    store.receive({ type: "playerConnected", ...person("cal") });
    expect(blinks).toBe(1);
    // You drop and come back; the roster you come back to has someone new on it.
    clock = 20_000;
    store.connectionLost();
    store.receive({
      type: "welcome",
      protocolVersion: 1,
      self: { userId: "me", role: "solver" },
      board: board([
        { ...person("ana"), connected: true },
        { ...person("ben"), connected: true },
        { ...person("cal"), connected: true },
        { ...person("dee"), connected: true },
      ]),
    });
    expect(blinks).toBe(1);
  });
});

describe("the header's beat", () => {
  it("each blink is a new beat, and every mark listening hears it", () => {
    const beat = createHeaderBlink();
    expect(beat.get()).toBe(0);
    let heard = 0;
    const stop = beat.subscribe(() => (heard += 1));
    beat.fire();
    expect(beat.get()).toBe(1);
    beat.fire();
    expect(beat.get()).toBe(2);
    expect(heard).toBe(2);
    stop();
    beat.fire();
    expect(heard).toBe(2);
  });

  it("a finish cuts the beat short: the cut beat is named, and the next is not", () => {
    const beat = createHeaderBlink();
    let heard = 0;
    beat.subscribe(() => (heard += 1));
    beat.fire();
    expect(beat.cutBeat()).toBe(0);
    beat.cut();
    expect(beat.cutBeat()).toBe(1);
    expect(heard).toBe(2);
    beat.fire();
    expect(beat.get()).toBe(2);
    expect(beat.cutBeat()).toBe(1);
  });
});
