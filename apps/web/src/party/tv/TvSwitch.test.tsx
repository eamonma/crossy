// @vitest-environment happy-dom
// The switch between Roll call and the open clues on a live TV, through the real store and clock:
// a mini's quiet hands the screen to the open clues, one stray letter leaves them up, sustained
// typing hands the board back, and the first time each happens in the room a line says why.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Board, Participant } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { boardById } from "../../domain/boards";
import { GameStore } from "../../store/gameStore";
import { PartyTv } from "./PartyTv";
import { stallMs } from "./phase";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const puzzle = boardById("mini").puzzle;
const CELLS = puzzle.cols * puzzle.rows;
const across = puzzle.acrossClues;
const STALL = stallMs(puzzle.cols, puzzle.rows);

const JOHNNY: Participant = {
  userId: "johnny",
  displayName: "Johnny",
  avatarUrl: null,
  color: "#e5484d",
  role: "solver",
  connected: true,
};

function snapshot(): Board {
  const cells: Board["cells"][number][] = Array.from({ length: CELLS }, () => ({
    v: null,
    by: null,
  }));
  cells[across[0]!.cells[0]!] = { v: "A", by: "johnny" };
  return {
    seq: 1,
    status: "ongoing",
    firstFillAt: new Date().toISOString(),
    completedAt: null,
    abandonedAt: null,
    cells,
    checkedWrongCells: [],
    checkCount: 0,
    checkVote: null,
    participants: [JOHNNY],
    cursors: [],
    recentCommandIds: [],
    stats: null,
  };
}

let host: HTMLDivElement;
let root: Root;
let seq = 1;

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  seq = 1;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

function tv(): GameStore {
  const store = new GameStore({ transport: { send() {} } });
  act(() => store.receive({ type: "sync", board: snapshot() }));
  act(() =>
    root.render(
      <PartyTv
        store={store}
        puzzle={puzzle}
        gameId="g-1"
        code={null}
        name="Friday"
      />,
    ),
  );
  return store;
}

const free = across.slice(1).flatMap((c) => c.cells);

function letter(store: GameStore) {
  seq += 1;
  const cell = free[seq]!;
  act(() =>
    store.receive({
      type: "cellSet",
      seq,
      cell,
      value: "E",
      by: "johnny",
      commandId: `c${seq}`,
      at: new Date().toISOString(),
    }),
  );
}

function wait(ms: number) {
  act(() => vi.advanceTimersByTime(ms));
}

const mode = () => host.querySelector(".tv")?.getAttribute("data-mode");
const toast = () => host.querySelector(".tv-toast")?.textContent ?? null;

describe("the TV's switch between Roll call and the open clues", () => {
  it("waits out the grid's quiet, holds through a stray letter, and hands back on sustained typing", () => {
    const store = tv();
    expect(mode()).toBe("roll");

    wait(STALL - 2_000);
    expect(mode()).toBe("roll");
    wait(2_000);
    expect(mode()).toBe("open");
    expect(toast()).toBe(Copy.party.reason.quiet);

    // One stray letter: the open clues stay, then and a while after.
    wait(10_000);
    letter(store);
    wait(1_000);
    expect(mode()).toBe("open");
    wait(40_000);
    expect(mode()).toBe("open");

    // Three letters inside half a minute hand the board back.
    letter(store);
    wait(5_000);
    letter(store);
    wait(5_000);
    letter(store);
    wait(1_000);
    expect(mode()).toBe("roll");
    expect(toast()).toBe(Copy.party.reason.typing);
  });

  it("explains each switch only the first time in the room", () => {
    const store = tv();
    wait(STALL);
    expect(toast()).toBe(Copy.party.reason.quiet);
    letter(store);
    letter(store);
    letter(store);
    wait(1_000);
    expect(mode()).toBe("roll");
    wait(10_000);

    wait(STALL);
    expect(mode()).toBe("open");
    expect(toast()).toBeNull();
    letter(store);
    letter(store);
    letter(store);
    wait(1_000);
    expect(mode()).toBe("roll");
    expect(toast()).toBeNull();
  });

  it("follows a phone's open clues switch both ways, and says so", () => {
    const store = tv();
    act(() =>
      store.receive({
        type: "screenOptions",
        openClues: true,
        joinCode: false,
      }),
    );
    expect(mode()).toBe("open");
    expect(toast()).toBe(Copy.party.reason.openOn);
    act(() =>
      store.receive({
        type: "screenOptions",
        openClues: false,
        joinCode: false,
      }),
    );
    expect(mode()).toBe("roll");
    expect(toast()).toBe(Copy.party.reason.openOff);
  });
});
