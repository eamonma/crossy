// What an actor does once its save is refused because another process has saved the game (INV-7): it is over,
// and everybody is sent back to load what is stored. After any other fault it stays. Pure unit tests over a
// port whose saves go wrong as each test says; the real refusals are in one-writer.integration.test.ts.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GameActor } from "./actor";
import type { Connection, SeatConnection } from "./actor";
import { hydrateGame } from "./hydrate";
import { AnotherWriterError } from "./writer";
import type { GamePersistence } from "./writer";

const FLUSH_MS = 1_000;

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** An actor whose saves fail with this, until it is told otherwise. */
function actorFailingWith(error: Error) {
  const flush = vi.fn<GamePersistence["flush"]>().mockRejectedValue(error);
  const onAnotherWriter = vi.fn();
  const actor = new GameActor(
    "g1",
    hydrateGame(
      { rows: 1, cols: 3, blocks: [], solution: ["A", "B", "C"] },
      null,
    ),
    { flush, flushTerminal: () => Promise.reject(error) },
    () => new Date(Date.now()),
    { flushIntervalMs: FLUSH_MS },
    undefined,
    undefined,
    onAnotherWriter,
  );
  return { actor, flush, onAnotherWriter };
}

function member(userId: string) {
  return {
    userId,
    role: "solver",
    send: vi.fn(),
    close: vi.fn(),
  } satisfies Connection;
}
const screen = () =>
  ({
    seatId: "s1",
    socketId: "t1",
    send: vi.fn(),
    close: vi.fn(),
    reread: async () => {},
  }) satisfies SeatConnection;

const letter = (commandId: string, cell: number) => ({
  type: "placeLetter" as const,
  commandId,
  cell,
  value: "Z",
});

describe("INV-7: an actor whose save another process has beaten is over", () => {
  it("closes every socket, a screen's too, with the code they connect again after, and tells the registry", async () => {
    const logged = vi.spyOn(console, "error").mockReturnValue(undefined);
    const refusal = new AnotherWriterError("g1", 1);
    const { actor, onAnotherWriter } = actorFailingWith(refusal);
    const [ana, bo, tv] = [member("ana"), member("bo"), screen()];
    actor.addConnection(ana);
    actor.addConnection(bo);
    actor.addSeat(tv, true);
    await actor.submit(ana, letter("c1", 0));
    expect(ana.close).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(FLUSH_MS);

    for (const socket of [ana, bo, tv])
      expect(socket.close).toHaveBeenCalledExactlyOnceWith(
        1001,
        expect.any(String),
      );
    expect(onAnotherWriter).toHaveBeenCalledOnce();
    expect(logged).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("g1"),
      refusal,
    );
  });

  it("takes nobody and nothing more: a letter that was on its way is told to nobody and never saved", async () => {
    vi.spyOn(console, "error").mockReturnValue(undefined);
    const { actor, flush } = actorFailingWith(new AnotherWriterError("g1", 1));
    const ana = member("ana");
    actor.addConnection(ana);
    await actor.submit(ana, letter("c1", 0));
    await vi.advanceTimersByTimeAsync(FLUSH_MS);
    ana.send.mockClear();

    await actor.submit(ana, letter("c2", 1));
    await vi.advanceTimersByTimeAsync(FLUSH_MS);
    await actor.drain();

    expect(ana.send).not.toHaveBeenCalled();
    expect(flush).toHaveBeenCalledOnce();
    expect(actor.addConnection(member("bo"))).toEqual({ attached: false });
    expect(actor.addSeat(screen(), true)).toBe(false);
  });
});

describe("INV-5: after any other fault the actor stays", () => {
  it("keeps the letters and the room, and saves both letters with the next try", async () => {
    vi.spyOn(console, "error").mockReturnValue(undefined);
    const { actor, flush, onAnotherWriter } = actorFailingWith(
      new Error("the database is away"),
    );
    const ana = member("ana");
    actor.addConnection(ana);
    await actor.submit(ana, letter("c1", 0));
    await vi.advanceTimersByTimeAsync(FLUSH_MS);
    expect(ana.close).not.toHaveBeenCalled();
    expect(onAnotherWriter).not.toHaveBeenCalled();

    flush.mockResolvedValue(undefined);
    await actor.submit(ana, letter("c2", 1));
    await vi.advanceTimersByTimeAsync(FLUSH_MS);
    expect(flush.mock.lastCall![1].map((event) => event.seq)).toEqual([1, 2]);
    expect(actor.pendingFlushCount).toBe(0);
  });
});
