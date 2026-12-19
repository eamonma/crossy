// @vitest-environment happy-dom
// The room's reactions on the party TV (PROTOCOL.md §9, §12b): a seat receives `reaction` like a
// member, and the TV draws each one as the phone's sticker on the square it names, on whichever
// board it shows. Staged for a sofa: larger, standing longer, one per person and emoji, a cap on
// how many stand at once, and the TV itself never sends one.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  Board,
  ClientMessage,
  Participant,
  RoomPlayback,
} from "@crossy/protocol";
import { endgameFixture } from "../../demo/endgameFixtures";
import { BURST_MS, REACTION_DECAY_MS } from "../../reactions/reactionModel";
import { GameStore } from "../../store/gameStore";
import { createFollower, roomFeedOf } from "../follower/follower";
import { createScreenPlayer, TV_TIMING } from "../follower/screen";
import { PartyTv } from "./PartyTv";
import { TV_REACTION_DECAY_MS, tvReactionCap } from "./tvReactions";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const fixture = endgameFixture("four");
const puzzle = fixture.puzzle;
const CELLS = puzzle.cols * puzzle.rows;
const [ADA, BO, CY] = fixture.members as [
  (typeof fixture.members)[number],
  (typeof fixture.members)[number],
  (typeof fixture.members)[number],
];
const open = [...Array(CELLS).keys()].filter((c) => !puzzle.blocks.has(c));

let host: HTMLDivElement;
let root: Root;
let sent: ClientMessage[];
const cleanups: (() => void)[] = [];

beforeEach(() => {
  vi.useFakeTimers({
    toFake: [
      "setTimeout",
      "clearTimeout",
      "setInterval",
      "clearInterval",
      "Date",
    ],
  });
  sent = [];
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  for (const c of cleanups.splice(0)) c();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function participants(): Participant[] {
  return fixture.members.map((m) => ({
    userId: m.userId,
    displayName: m.name,
    avatarUrl: null,
    color: "#e5484d",
    role: "solver",
    connected: true,
  }));
}

function board(status: "ongoing" | "completed", over: Partial<Board> = {}) {
  const done = status === "completed";
  return {
    seq: 40,
    status,
    firstFillAt: "2026-12-15T20:00:00Z",
    completedAt: done ? "2026-12-15T20:09:00Z" : null,
    abandonedAt: null,
    cells: Array.from({ length: CELLS }, (_, i) =>
      puzzle.blocks.has(i) || (!done && i % 2 === 0)
        ? { v: null, by: null }
        : { v: fixture.letters.get(i) ?? "A", by: BO.userId },
    ),
    checkedWrongCells: [],
    checkCount: 0,
    checkVote: null,
    participants: participants(),
    cursors: [],
    recentCommandIds: [],
    stats: done
      ? {
          solveTimeSeconds: 540,
          totalEvents: 20,
          participantCount: 4,
          checkCount: 0,
        }
      : null,
    playback: null,
    screens: 1,
    ...over,
  } satisfies Board;
}

function roomStore(b: Board): GameStore {
  const store = new GameStore({ transport: { send: (m) => sent.push(m) } });
  store.receive({ type: "sync", board: b });
  return store;
}

const tvOf = (
  store: GameStore,
  props: Partial<Parameters<typeof PartyTv>[0]> = {},
) =>
  act(() =>
    root.render(
      <PartyTv
        store={store}
        puzzle={puzzle}
        code={null}
        name="Friday"
        {...props}
      />,
    ),
  );

const react = (store: GameStore, userId: string, emoji: string, cell: number) =>
  act(() => store.receive({ type: "reaction", userId, emoji, cell }));

const stickers = () => [
  ...host.querySelectorAll(".tv-board .tv-stickers .sticker"),
];
const standing = () =>
  stickers().filter((s) => s.querySelector(".sticker-pop--leaving") === null);

/** The square a sticker sits on, from its percentage anchor (the seeded scatter stays inside it). */
function cellOf(sticker: Element): number {
  const el = sticker as HTMLElement;
  const col = Math.floor((parseFloat(el.style.left) / 100) * puzzle.cols);
  const row = Math.floor((parseFloat(el.style.top) / 100) * puzzle.rows);
  return row * puzzle.cols + col;
}

describe("the room's reactions on the party TV (PROTOCOL.md §9, §12b)", () => {
  it("§12b: a reaction lands as a sticker on the square it names, on the live board", () => {
    const store = roomStore(board("ongoing"));
    tvOf(store);
    expect(host.querySelector(".tv-board .tv-layer")).not.toBeNull();
    react(store, ADA.userId, "🔥", open[3]!);
    expect(stickers()).toHaveLength(1);
    expect(stickers()[0]!.textContent).toBe("🔥");
    expect(cellOf(stickers()[0]!)).toBe(open[3]);
  });

  it("§9: one person's same emoji coalesces into one sticker, moved to the newest square; another person's is its own", () => {
    const store = roomStore(board("ongoing"));
    tvOf(store);
    react(store, ADA.userId, "🔥", open[1]!);
    react(store, ADA.userId, "🔥", open[5]!);
    expect(stickers()).toHaveLength(1);
    expect(cellOf(stickers()[0]!)).toBe(open[5]);
    react(store, BO.userId, "🔥", open[5]!);
    react(store, ADA.userId, "🐐", open[5]!);
    expect(stickers()).toHaveLength(3);
  });

  it("§9: it stands longer than a phone's, then fades and is gone", () => {
    expect(TV_REACTION_DECAY_MS).toBeGreaterThan(REACTION_DECAY_MS);
    const store = roomStore(board("ongoing"));
    tvOf(store);
    react(store, ADA.userId, "🔥", open[2]!);
    const layer = host.querySelector<HTMLElement>(".tv-stickers")!;
    // The CSS fade and the model's clock are one number.
    expect(layer.style.getPropertyValue("--sticker-life")).toBe(
      `${TV_REACTION_DECAY_MS}ms`,
    );
    act(() => vi.advanceTimersByTime(REACTION_DECAY_MS + 1));
    expect(stickers()).toHaveLength(1);
    act(() => vi.advanceTimersByTime(TV_REACTION_DECAY_MS - REACTION_DECAY_MS));
    expect(stickers()).toHaveLength(0);
  });

  it("§9: a burst never stands more than the cap; the oldest steps out first", () => {
    const store = roomStore(board("ongoing"));
    tvOf(store);
    const cap = tvReactionCap(puzzle);
    expect(cap).toBeGreaterThanOrEqual(3);
    expect(cap).toBeLessThanOrEqual(6);
    const emoji = ["🔥", "🤔", "🐐", "💀", "😭"];
    for (let i = 0; i < 12; i += 1) {
      const who = fixture.members[i % fixture.members.length]!;
      react(store, who.userId, emoji[i % emoji.length]!, open[i]!);
      act(() => vi.advanceTimersByTime(20));
    }
    expect(standing().length).toBe(cap);
    expect(standing().map(cellOf)).toEqual(open.slice(12 - cap, 12));
    act(() => vi.advanceTimersByTime(1000));
    expect(stickers().length).toBe(cap);
  });

  it("§9: draws them on the finished board too", () => {
    const store = roomStore(board("completed"));
    tvOf(store);
    react(store, CY.userId, "😭", open[0]!);
    expect(stickers()).toHaveLength(1);
    expect(cellOf(stickers()[0]!)).toBe(open[0]);
  });

  it("§9a: draws them on the screening's board, beneath a word a member lifts", () => {
    const player = createScreenPlayer({
      play: { keystrokes: fixture.keystrokes, picks: fixture.picks },
      puzzle,
      members: fixture.members.map(({ userId, name }) => ({
        userId,
        name,
        color: "#e5484d",
      })),
      reduceMotion: true,
    });
    const clue = puzzle.acrossClues[0]!;
    const playback: RoomPlayback = {
      rev: 2,
      touchRev: 2,
      fp: player.log.fp,
      row: 3,
      state: "paused",
      by: BO.userId,
      word: { dir: "across", num: clue.number },
    };
    const store = roomStore(board("completed", { playback }));
    const follower = createFollower({
      role: "tv",
      userId: null,
      log: player.log,
      player: player.handle,
      feed: roomFeedOf(store),
      reduceMotion: true,
      timing: TV_TIMING,
    });
    cleanups.push(() => follower.dispose());
    tvOf(store, { screening: { player, follower } });
    expect(host.querySelector(".tv")?.getAttribute("data-screening")).toBe(
      "paused",
    );
    react(store, ADA.userId, "🔥", open[4]!);
    expect(stickers()).toHaveLength(1);
    expect(cellOf(stickers()[0]!)).toBe(open[4]);
    // The staged word stays on top: the stickers come before it in the board's paint order.
    const layer = host.querySelector(".tv-stickers")!;
    const lifted = host.querySelector(".tv-lifted")!;
    expect(lifted).not.toBeNull();
    expect(
      layer.compareDocumentPosition(lifted) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("§12b: the TV draws what it hears and sends nothing back", () => {
    const store = roomStore(board("ongoing"));
    tvOf(store);
    react(store, ADA.userId, "🔥", open[0]!);
    react(store, BO.userId, "🤔", open[1]!);
    act(() => vi.advanceTimersByTime(TV_REACTION_DECAY_MS));
    expect(sent.filter((m) => m.type === "react")).toEqual([]);
  });

  it("under Reduce Motion the layer says so, for its still appear and fade", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("reduce"),
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }));
    const store = roomStore(board("ongoing"));
    tvOf(store);
    react(store, ADA.userId, "🔥", open[0]!);
    expect(
      host.querySelector(".tv-stickers")?.hasAttribute("data-reduced"),
    ).toBe(true);
  });
});

describe("the finish spam on the party TV (PROTOCOL.md §9; D34)", () => {
  const spam = (
    store: GameStore,
    userId: string,
    cell: number,
    count: number,
  ) =>
    act(() =>
      store.receive({ type: "reaction", userId, emoji: "🔥", cell, count }),
    );
  const particles = () => [
    ...host.querySelectorAll(".tv-board .tv-stickers .burst-particle"),
  ];

  it("§9: a frame of many stickers rises as a fountain from its square, and clears within BURST_MS", () => {
    const store = roomStore(board("completed"));
    tvOf(store);
    spam(store, ADA.userId, open[4]!, 12);
    expect(particles()).toHaveLength(12);
    // One sticker stands beside it, as for any reaction.
    expect(stickers()).toHaveLength(1);
    act(() => vi.advanceTimersByTime(BURST_MS));
    expect(particles()).toHaveLength(0);
    expect(stickers()).toHaveLength(1);
  });

  it("§9: under reduced motion it draws no fountain, and the sticker counts what it stands for", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("reduce"),
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }));
    const store = roomStore(board("completed"));
    tvOf(store);
    spam(store, ADA.userId, open[4]!, 12);
    spam(store, ADA.userId, open[4]!, 20);
    expect(particles()).toHaveLength(0);
    expect(host.querySelector(".tv-stickers .sticker-count")?.textContent).toBe(
      "×32",
    );
  });
});
