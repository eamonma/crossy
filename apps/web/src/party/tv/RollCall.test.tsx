// @vitest-environment happy-dom
// Roll call through the real store, live: a TV that took its snapshot before the room filled. After a
// session redeploy the TV reconnects first and takes a snapshot holding the few who are back; the
// rest return one `playerConnected` at a time. Each of them must reach the roll with the clue they
// are on, from their cursor or from the letters they write, as the people in the snapshot do.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Board, Participant } from "@crossy/protocol";
import { boardById } from "../../domain/boards";
import { GameStore } from "../../store/gameStore";
import { PartyTv } from "./PartyTv";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const puzzle = boardById("mini").puzzle;
const CELLS = puzzle.cols * puzzle.rows;
const across = puzzle.acrossClues;

function person(userId: string, displayName: string): Participant {
  return {
    userId,
    displayName,
    avatarUrl: null,
    color: "#e5484d",
    role: "solver",
    connected: true,
  };
}

const PICTURE = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";

const JOHNNY = person("johnny", "Johnny");
const BO = person("bo", "Bo");
const CY = person("cy", "Cy");

function snapshot(over: Partial<Board> = {}): Board {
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
    cursors: [
      { userId: "johnny", cell: across[0]!.cells[0]!, direction: "across" },
    ],
    recentCommandIds: [],
    stats: null,
    ...over,
  };
}

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

/** The roll as the TV draws it: each name and where they are, null for a name alone. */
function roll(): { name: string; where: string | null }[] {
  return [...host.querySelectorAll(".tv-roll-list .tv-roll-row")]
    .filter((li) => !li.classList.contains("tv-roll-seat"))
    .map((li) => ({
      name: li.querySelector(".tv-roll-name")?.textContent ?? "",
      where:
        [...li.querySelectorAll(".tv-roll-where")]
          .map((s) => s.textContent)
          .join("") || null,
    }));
}

function seatTv(): GameStore {
  const store = new GameStore({ transport: { send() {} } });
  // A seat's welcome reaches the store as a snapshot (seatTransport.ts).
  act(() => store.receive({ type: "sync", board: snapshot() }));
  act(() =>
    root.render(
      <PartyTv store={store} puzzle={puzzle} code={null} name="Friday" />,
    ),
  );
  return store;
}

describe("Roll call on a live TV", () => {
  it("places someone who arrives after the TV's snapshot, from their cursor", () => {
    const store = seatTv();
    expect(roll()).toEqual([{ name: "Johnny", where: expect.any(String) }]);

    act(() => store.receive({ type: "playerConnected", ...BO }));
    act(() =>
      store.receive({
        type: "cursor",
        userId: "bo",
        cell: across[1]!.cells[0]!,
        direction: "across",
      }),
    );

    const bo = roll().find((r) => r.name === "Bo");
    expect(bo?.where).not.toBeNull();
  });

  it("places someone who arrives after the TV's snapshot, from the letters they write", () => {
    const store = seatTv();
    act(() => store.receive({ type: "playerConnected", ...CY }));
    const [first, second] = across[2]!.cells;
    act(() =>
      store.receive({
        type: "cellSet",
        seq: 2,
        cell: first!,
        value: "C",
        by: "cy",
        commandId: "c1",
        at: new Date().toISOString(),
      }),
    );
    act(() =>
      store.receive({
        type: "cellSet",
        seq: 3,
        cell: second!,
        value: "D",
        by: "cy",
        commandId: "c2",
        at: new Date().toISOString(),
      }),
    );

    const cy = roll().find((r) => r.name === "Cy");
    expect(cy?.where).not.toBeNull();
  });

  it("PROTOCOL.md section 4: a person's picture lies over their initial, whose colour and glow the face keeps; a failed one is the initial", () => {
    const store = seatTv();
    act(() =>
      store.receive({ type: "playerConnected", ...BO, avatarUrl: PICTURE }),
    );
    const face = (name: string) =>
      [...host.querySelectorAll(".tv-roll-list .tv-roll-row")]
        .find((li) => li.querySelector(".tv-roll-name")?.textContent === name)
        ?.querySelector<HTMLElement>(".tv-roll-face");

    expect(face("Johnny")?.querySelector("img")).toBeNull();
    const bo = face("Bo");
    const img = bo?.querySelector("img");
    expect(img?.getAttribute("src")).toBe(PICTURE);
    expect(img?.getAttribute("alt")).toBe("");
    expect(bo?.textContent).toBe("B");
    expect(bo?.dataset["glow"]).toBeDefined();

    act(() => {
      img?.dispatchEvent(new Event("error"));
    });
    expect(face("Bo")?.querySelector("img")).toBeNull();
    expect(face("Bo")?.textContent).toBe("B");
  });
});
