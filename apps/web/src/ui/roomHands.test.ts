// Which squares show a hand, and in whose colour (DESIGN.md D54), through the real store.
import type { Board, CellSetMessage } from "@crossy/protocol";
import { describe, expect, it } from "vitest";
import { NO_HANDS } from "../grid/hands";
import { A_HAND, I_HAND, LATER_HAND } from "../grid/hands.test-util";
import { handPath } from "../grid/parts/handPath";
import { GameStore } from "../store/gameStore";
import { roomHands } from "./roomHands";

type Cell = Board["cells"][number];
function room(cells: readonly Cell[], status: Board["status"] = "ongoing") {
  const store = new GameStore({ transport: { send() {} } });
  store.receive({
    type: "welcome",
    protocolVersion: 1,
    self: { userId: "me", role: "solver" },
    board: {
      seq: 1,
      status,
      firstFillAt: null,
      completedAt: null,
      abandonedAt: null,
      cells: Array.from(
        { length: 4 },
        (_, cell) => cells[cell] ?? { v: null, by: null },
      ),
      checkedWrongCells: [],
      checkCount: 0,
      participants: [],
      cursors: [],
      recentCommandIds: [],
      stats: null,
    },
  });
  let seq = 1;
  return {
    store,
    hear(set: Partial<CellSetMessage>): void {
      seq += 1;
      store.receive({
        type: "cellSet",
        seq,
        cell: 0,
        value: "A",
        by: "ana",
        commandId: `c${seq}`,
        at: "2027-01-01T00:00:00Z",
        ...set,
      });
    },
  };
}
const colorOf = (by: string) => (by === "me" ? null : `color of ${by}`);
const A = { text: A_HAND, path: handPath(A_HAND) };
const I = { text: I_HAND, path: handPath(I_HAND) };

describe("a room's hands (D54)", () => {
  it("has a friend's in their colour, one's own in ink, and nothing for a typed letter", () => {
    const { store } = room([
      { v: "A", by: "ana", h: A_HAND },
      { v: "I", by: "me", h: I_HAND },
      { v: "B", by: "ana" },
    ]);
    expect(roomHands(store, 4, colorOf)).toEqual(
      new Map([
        [0, { ...A, color: "color of ana" }],
        [1, { ...I, color: null }],
      ]),
    );
  });

  it("leaves out one that does not read, so its letter is in print", () => {
    const { store } = room([{ v: "A", by: "ana", h: LATER_HAND }]);
    expect(store.renderHand(0)).toBe(LATER_HAND);
    expect(roomHands(store, 4, colorOf)).toBe(NO_HANDS);
  });

  it("has one that is not sent yet, in ink, over a friend's letter (INV-10)", () => {
    const { store } = room([{ v: "A", by: "ana", h: A_HAND }]);
    store.placeLetter(0, "I", "mine", false, I_HAND);
    expect(roomHands(store, 4, colorOf).get(0)).toEqual({ ...I, color: null });
    store.placeLetter(0, "I");
    expect(roomHands(store, 4, colorOf)).toBe(NO_HANDS);
  });

  it("is all ink once the board is solved, and keeps its colours on one that was given up", () => {
    const cells = [{ v: "A", by: "ana", h: A_HAND }];
    const inks = (status: Board["status"]) =>
      roomHands(room(cells, status).store, 4, colorOf).get(0)?.color;
    expect(inks("completed")).toBeNull();
    expect(inks("abandoned")).toBe("color of ana");
  });

  it("is the same map until a hand comes, goes or changes, and keeps the squares that did not", () => {
    const { store, hear } = room([{ v: "A", by: "ana", h: A_HAND }]);
    const first = roomHands(store, 4, colorOf);
    hear({ cell: 2, value: "B" });
    expect(roomHands(store, 4, colorOf, first)).toBe(first);
    hear({ cell: 3, value: "I", hand: I_HAND });
    const second = roomHands(store, 4, colorOf, first);
    expect([...second.keys()]).toEqual([0, 3]);
    expect(second.get(0)).toBe(first.get(0));
    // Typed over with the same letter, it is a printed letter.
    hear({ cell: 3, value: "I" });
    expect([...roomHands(store, 4, colorOf, second).keys()]).toEqual([0]);
  });
});
