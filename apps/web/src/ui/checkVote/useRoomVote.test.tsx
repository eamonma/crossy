// @vitest-environment happy-dom
// What the rest of the room may ask of a check vote, on the real store with no room drawn round it. The room
// itself, drawn, is room.test.tsx.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Board, ClientMessage, ServerMessage } from "@crossy/protocol";
import { GameStore } from "../../store/gameStore";
import { useRoomVote } from "./useRoomVote";
import type { RoomVote } from "./useRoomVote";

const puzzle = { cols: 2, rows: 2, blocks: new Set([3]) };
const AT = "2026-12-30T20:00:00Z";

let root: Root;
let store: GameStore;
let frames: ClientMessage[];
let vote: RoomVote;
function Owner() {
  vote = useRoomVote({ store, puzzle });
  return null;
}

beforeEach(async () => {
  (globalThis as Record<string, unknown>)["IS_REACT_ACT_ENVIRONMENT"] = true;
  vi.useFakeTimers({ now: Date.parse(AT) });
  frames = [];
  store = new GameStore({ transport: { send: (m) => frames.push(m) } });
  store.receive({
    type: "welcome",
    protocolVersion: 1,
    self: { userId: "me", role: "solver" },
    board: {
      seq: 1,
      status: "ongoing",
      firstFillAt: AT,
      completedAt: null,
      abandonedAt: null,
      cells: ["A", "B", "C", null].map((v) => ({ v, by: v && "me" })),
      checkedWrongCells: [],
      checkCount: 0,
      checkVote: null,
      participants: ["mara", "me"].map((userId) => ({
        userId,
        displayName: userId,
        avatarUrl: null,
        color: "#6F66D4",
        role: "solver",
        connected: true,
      })),
      cursors: [],
      recentCommandIds: [],
      stats: null,
    } satisfies Board,
  });
  root = createRoot(document.createElement("div"));
  await act(async () => root.render(<Owner />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
});

const wait = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const hear = (...messages: ServerMessage[]) =>
  act(async () => messages.forEach((m) => store.receive(m)));
const opened = (electorate: string[]): ServerMessage => ({
  type: "checkVoteOpened",
  seq: 2,
  by: "me",
  electorate,
  needed: electorate.length,
  expiresAt: "2026-12-30T20:00:30Z",
  commandId: "c1",
  at: AT,
});
const passed: ServerMessage[] = [
  { type: "checkVoteClosed", seq: 3, voteSeq: 2, outcome: "passed", at: AT },
  {
    type: "puzzleChecked",
    seq: 4,
    wrongCells: [1],
    checkCount: 1,
    commandId: "c1",
    at: AT,
  },
];

it("stands open, then closing until its last word is gone, and the marks come with the wash", async () => {
  expect(vote.standing).toBe("none");
  await hear(opened(["mara", "me"]));
  expect(vote.standing).toBe("open");
  expect(vote.control.voteOpen).toBe(true);
  await hear(...passed);
  expect(vote.standing).toBe("closing");
  expect(vote.control).toMatchObject({ voteOpen: false, checkCount: 1 });
  expect([...vote.marks]).toEqual([]);
  await wait(600);
  expect([...vote.marks]).toEqual([1]);
  await wait(900);
  expect(vote.standing).toBe("none");
  expect([...vote.marks]).toEqual([1]);
});

it("is never there for somebody alone, whose marks come at once", async () => {
  await hear(opened(["me"]));
  expect(vote.standing).toBe("none");
  await hear(...passed);
  expect(vote.standing).toBe("none");
  expect([...vote.marks]).toEqual([1]);
});

it("asks for a check only while every square is filled, counted at the press", async () => {
  const { onCheckPuzzle } = vote.control;
  expect(vote.control).toMatchObject({ emptyCount: 0, solo: false });
  await act(async () => {
    expect(onCheckPuzzle()).toBe(true);
    store.receive({
      type: "cellSet",
      seq: 2,
      cell: 0,
      value: null,
      by: "mara",
      commandId: "c2",
      at: AT,
    });
    expect(onCheckPuzzle()).toBe(false);
  });
  expect(frames.map((f) => f.type)).toEqual(["checkPuzzle"]);
  expect(vote.control.emptyCount).toBe(1);
});
