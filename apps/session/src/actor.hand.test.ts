// A letter's hand through the actor (PROTOCOL.md §4 to §6; DESIGN.md §9; D54), over a real GameActor with
// recording connections and a recording persistence port: what is broadcast, handed on to be
// written and kept in the board, and what becomes of a hand that does not read. The hands are made up.

import { afterEach, describe, expect, it, vi } from "vitest";
import type { CellSet } from "@crossy/engine";
import { LONGEST_TEXT } from "@crossy/hand";
import type { PlaceLetterMessage, ServerMessage } from "@crossy/protocol";
import { GameActor } from "./actor";
import type { Connection } from "./actor";
import { hydrateGame } from "./hydrate";
import type { GamePersistence, StateSnapshot } from "./writer";

const HAND = "AQECZms1QGZ0zWA";

function room() {
  const events: CellSet[] = [];
  const frames: ServerMessage[] = [];
  let stored: StateSnapshot | null = null;
  const persistence: GamePersistence = {
    flush: async (_game, flushed, _checks, _votes, snapshot) => {
      events.push(...flushed);
      stored = snapshot;
    },
    flushTerminal: async () => {
      throw new Error("no game here ends");
    },
  };
  const actor = new GameActor(
    "game-1",
    hydrateGame(
      { rows: 1, cols: 3, blocks: [], solution: ["A", "B", "C"] },
      null,
    ),
    persistence,
    () => new Date("2027-01-01T00:00:00.000Z"),
    { flushEventThreshold: 1, flushIntervalMs: 600_000 },
  );
  const writer: Connection = {
    userId: "u1",
    role: "solver",
    send: (frame) => frames.push(frame),
  };
  actor.addConnection(writer);
  let count = 0;
  return {
    events,
    place: (letter: Partial<PlaceLetterMessage>) =>
      actor.submit(writer, {
        type: "placeLetter",
        commandId: `c${++count}`,
        cell: 0,
        value: "A",
        ...letter,
      }),
    sets: () => frames.filter((f) => f.type === "cellSet"),
    errors: () => frames.filter((f) => f.type === "error"),
    square: () => [actor.snapshotBoard([]).cells[0], stored?.board.cells[0]],
  };
}

afterEach(() => vi.restoreAllMocks());

describe("a handwritten letter through the actor (PROTOCOL.md §6; D54; INV-5)", () => {
  it("broadcasts the hand, hands it on to be written and keeps it in the board, a guess's too", async () => {
    const { place, sets, events, square } = room();
    await place({ hand: HAND, pencil: true });
    expect(sets()).toMatchObject([{ seq: 1, pencil: true, hand: HAND }]);
    expect(events).toMatchObject([{ seq: 1, pencil: true, hand: HAND }]);
    const written = { v: "A", by: "u1", p: true, h: HAND };
    // The stored board keeps where the hand is, and not the hand.
    expect(square()).toEqual([
      written,
      { v: "A", by: "u1", p: true, handSeq: 1 },
    ]);
  });

  it("takes the hand away when the same person types the same letter", async () => {
    const { place, sets, events, square } = room();
    await place({ hand: HAND });
    await place({});
    expect(sets()[1]).toMatchObject({ seq: 2, value: "A" });
    expect(sets()[1]).not.toHaveProperty("hand");
    expect(events[1]).not.toHaveProperty("hand");
    expect(square()).toEqual([
      { v: "A", by: "u1" },
      { v: "A", by: "u1" },
    ]);
  });
});

describe("a hand that does not read never costs the letter (PROTOCOL.md §5; D54)", () => {
  it.each([
    ["text", "not a hand"],
    ["version", `Ag${HAND.slice(2)}`],
    ["short", HAND.slice(0, 12)],
    ["long", `${HAND}${"A".repeat(LONGEST_TEXT)}`],
    ["short", ""],
  ])(
    "drops it, keeps the letter and its pencil, and logs the reason %s without the content or whose it is",
    async (reason, hand) => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const { place, sets, errors, events, square } = room();
      await place({ hand, pencil: true });
      expect(errors()).toEqual([]);
      expect(sets()).toMatchObject([{ seq: 1, value: "A", pencil: true }]);
      expect(sets()[0]).not.toHaveProperty("hand");
      expect(events[0]).not.toHaveProperty("hand");
      const printed = { v: "A", by: "u1", p: true };
      expect(square()).toEqual([printed, printed]);
      expect(warn.mock.calls).toEqual([
        [`session: hand dropped game=game-1 reason=${reason}`],
      ]);
    },
  );
});
