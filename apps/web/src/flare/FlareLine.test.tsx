// @vitest-environment happy-dom
// The line outside the board and the flare's clock in a room (design/solve/FLARE.md F10 to F18),
// through the real store fed the frames a session sends, with a fake clock. The line says who and
// where, offers to go and back, clears on time, on a dismiss and when the game leaves `ongoing`,
// never takes focus or moves a cursor, and speaks once per call.
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import type { Board, ClientMessage, FlareNotice } from "@crossy/protocol";
import type { Direction } from "@crossy/engine";
import { GameStore } from "../store/gameStore";
import { FlareLine } from "./FlareLine";
import { useRoomFlare } from "./useRoomFlare";
import { fixturePuzzle } from "./fixture";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const puzzle = fixturePuzzle();

const GIF =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
/** Pictures by person, as the room sends them. */
const pictures: Record<string, string> = { jun: GIF };

function board(): Board {
  const person = (userId: string, displayName: string, color: string) => ({
    userId,
    displayName,
    avatarUrl: pictures[userId] ?? null,
    color,
    role: "solver" as const,
    connected: true,
  });
  return {
    seq: 0,
    status: "ongoing",
    firstFillAt: null,
    completedAt: null,
    abandonedAt: null,
    cells: [],
    checkedWrongCells: [],
    checkCount: 0,
    participants: [
      person("me", "Ivo", "#17917F"),
      person("mara", "Mara", "#6F66D4"),
      person("jun", "Jun", "#DE5722"),
    ],
    cursors: [],
    recentCommandIds: [],
    stats: null,
  };
}

let host: HTMLDivElement;
let root: Root;
let store: GameStore;
let frames: ClientMessage[];
let cursor: { cell: number; direction: Direction };
let moved: { cell: number; direction: Direction }[];
let shownFlag: { boardShown: boolean; reduced: boolean };

function Harness() {
  const [sel, setSel] = useState(cursor);
  const flare = useRoomFlare({
    store,
    puzzle,
    boardShown: shownFlag.boardShown,
    reduced: shownFlag.reduced,
  });
  return (
    <>
      <input data-testid="elsewhere" />
      {flare.shown !== null && flare.phase !== null && (
        <FlareLine
          shown={flare.shown}
          phase={flare.phase}
          isDark={false}
          reduced={shownFlag.reduced}
          cursor={sel}
          onGo={() => {
            const goal = flare.go(sel);
            if (goal !== null) {
              moved.push(goal);
              setSel(goal);
            }
          }}
          onBack={() => {
            const from = flare.back();
            if (from !== null) {
              moved.push(from);
              setSel(from);
            }
          }}
          onDismiss={flare.dismiss}
        />
      )}
      <p data-testid="spoken">{flare.announce}</p>
    </>
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  frames = [];
  moved = [];
  cursor = { cell: 0, direction: "across" };
  shownFlag = { boardShown: true, reduced: false };
  store = new GameStore({ transport: { send: (m) => frames.push(m) } });
  store.receive({
    type: "welcome",
    protocolVersion: 1,
    self: { userId: "me", role: "solver" },
    board: board(),
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root.render(<Harness />));
  frames.length = 0;
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

const flare = (userId: string, cell: number, direction: Direction) =>
  act(() => {
    store.receive({
      type: "flare",
      userId,
      cell,
      direction,
    } satisfies FlareNotice);
  });
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const line = () => host.querySelector<HTMLElement>("[data-flare-line]");
const go = () => host.querySelector<HTMLButtonElement>("[data-flare-go]");
const spoken = () => host.querySelector("[data-testid=spoken]")!.textContent;
const rerender = () => act(() => root.render(<Harness />));

describe("F11 the line", () => {
  it("F11: says who is here, the clue's short label and its text", () => {
    flare("mara", 8, "across");
    const text = line()!.textContent ?? "";
    expect(text).toContain("Mara is here");
    expect(text).toContain(
      Copy.solve.clueTag({ number: 4, direction: "across" }),
    );
    expect(text).toContain("Harbor sight at dawn");
  });
});

describe("F11 the caller's face", () => {
  const faces = () => [
    ...line()!.querySelectorAll<HTMLElement>("[aria-hidden] > span"),
  ];

  it("F11: a caller's picture lies over their initial on their colour; no picture is the initial", () => {
    flare("mara", 8, "across");
    flare("jun", 9, "across");
    const [mara, jun] = faces();
    expect(mara?.textContent).toBe("M");
    expect(mara?.querySelector("img")).toBeNull();
    const img = jun?.querySelector("img");
    expect(img?.getAttribute("src")).toBe(GIF);
    expect(img?.getAttribute("alt")).toBe("");
    expect(jun?.textContent).toBe("J");
    expect(jun?.style.background).not.toBe("");
    // The line still says who in words, so the picture is never the only name.
    expect(line()!.textContent).toContain("Mara and Jun are here");
  });

  it("PROTOCOL.md section 4: a picture that fails is the initial", () => {
    flare("jun", 9, "across");
    act(() => {
      faces()[0]!.querySelector("img")!.dispatchEvent(new Event("error"));
    });
    expect(faces()[0]!.querySelector("img")).toBeNull();
    expect(faces()[0]!.textContent).toBe("J");
  });
});

describe("F12 go, and back", () => {
  it("F12: the line's go moves the viewer's cursor to the called square and direction", () => {
    flare("mara", 8, "down");
    expect(go()!.getAttribute("aria-label")).toBe(
      Copy.room.flare.goTo({ label: "2 Down" }),
    );
    act(() => go()!.click());
    expect(moved).toEqual([{ cell: 8, direction: "down" }]);
  });

  it("F12: after going, the line offers the way back for about 4 seconds", () => {
    flare("mara", 8, "across");
    wait(3000);
    act(() => go()!.click());
    const back = host.querySelector<HTMLButtonElement>("[data-flare-back]")!;
    expect(back.textContent).toBe(Copy.room.flare.back({ label: "1 Across" }));
    wait(3900);
    expect(line()).not.toBeNull();
    act(() => back.click());
    expect(moved).toEqual([
      { cell: 8, direction: "across" },
      { cell: 0, direction: "across" },
    ]);
    expect(line()).toBeNull();
  });

  it("F12: on the called word already, the line shows without the go", () => {
    cursor = { cell: 9, direction: "across" };
    act(() => root.render(<Harness key="on-the-word" />));
    flare("mara", 8, "across");
    expect(line()).not.toBeNull();
    expect(go()).toBeNull();
  });

  it("F12: a dismiss clears the line at once", () => {
    flare("mara", 8, "across");
    const dismiss = host.querySelector<HTMLButtonElement>(
      "[data-flare-dismiss]",
    )!;
    expect(dismiss.getAttribute("aria-label")).toBe(Copy.room.flare.dismiss);
    act(() => dismiss.click());
    expect(line()).toBeNull();
  });
});

describe("F10 how long", () => {
  it("F10: the line holds 5 seconds, leaves over 300 ms, then is gone", () => {
    flare("mara", 8, "across");
    wait(4999);
    expect(line()!.dataset["phase"]).toBe("on");
    wait(1);
    expect(line()!.dataset["phase"]).toBe("fading");
    wait(300);
    expect(line()).toBeNull();
  });

  it("F10: the game leaving ongoing clears it at once", () => {
    flare("mara", 8, "across");
    act(() =>
      store.receive({
        type: "gameAbandoned",
        by: "me",
        seq: 1,
        at: new Date().toISOString(),
      }),
    );
    expect(line()).toBeNull();
  });
});

describe("F14 one at a time", () => {
  it("F14: a newer flare for another word replaces the line", () => {
    flare("mara", 8, "across");
    flare("jun", 15, "across");
    expect(line()!.textContent).toContain("Jun is here");
    expect(line()!.textContent).not.toContain("Mara");
  });

  it("F14: a newer flare in the same word joins it, and the time starts over", () => {
    flare("mara", 8, "across");
    wait(4000);
    flare("jun", 9, "across");
    expect(line()!.textContent).toContain("Mara and Jun are here");
    wait(4500);
    expect(line()!.dataset["phase"]).toBe("on");
  });
});

describe("F7, F13 never by itself", () => {
  it("F13: a flare takes no focus, sends nothing and moves no cursor", () => {
    const elsewhere = host.querySelector<HTMLInputElement>(
      "[data-testid=elsewhere]",
    )!;
    elsewhere.focus();
    flare("mara", 8, "across");
    flare("jun", 9, "across");
    expect(document.activeElement).toBe(elsewhere);
    expect(frames).toEqual([]);
    expect(moved).toEqual([]);
  });
});

describe("F15, F16 what shows nothing", () => {
  it("F15: the viewer's own flare from another device shows nothing", () => {
    flare("me", 8, "across");
    expect(line()).toBeNull();
  });

  it("F15: a sender the roster does not hold shows as common.someone", () => {
    flare("ghost", 8, "across");
    expect(line()!.textContent).toContain(`${Copy.common.someone} is here`);
  });

  it("F16: a flare while the board is off screen shows nothing, and is not kept for later", () => {
    shownFlag.boardShown = false;
    rerender();
    flare("mara", 8, "across");
    expect(line()).toBeNull();
    shownFlag.boardShown = true;
    rerender();
    expect(line()).toBeNull();
  });
});

describe("F17 reduced motion", () => {
  it("F17: the line arrives and leaves with a fade of 150 ms or less", () => {
    shownFlag.reduced = true;
    rerender();
    flare("mara", 8, "across");
    expect(line()!.dataset["reduced"]).toBe("true");
    wait(5000);
    expect(line()!.dataset["phase"]).toBe("fading");
    wait(150);
    expect(line()).toBeNull();
  });
});

describe("F18 spoken", () => {
  it("F18: speaks room.flare.announce once for a call, and once more for a join", () => {
    flare("mara", 8, "across");
    expect(spoken()).toBe("Mara is here, on 4 Across: Harbor sight at dawn");
    flare("jun", 9, "across");
    expect(spoken()).toBe(
      "Mara and Jun are here, on 4 Across: Harbor sight at dawn",
    );
  });
});
