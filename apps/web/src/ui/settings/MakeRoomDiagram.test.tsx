// @vitest-environment happy-dom
// The picture over "Make room for cross-references" as the page shows it (design/settings/UX.md,
// "Board"): what is drawn and nothing else, the switch moving it at once, Replay, and reduced
// motion. The facts and the moments are makeRoom.test.ts's.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { Copy } from "@crossy/copy/web";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NavPrefsProvider } from "../useNavPrefs";
import { SolvingSection } from "./SolvingSection";
import { MAKE_ROOM } from "./makeRoom";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const COPY = Copy.settings.solving;
const KEY = "crossy:nav:make-room";

let root: Root;
let host: HTMLElement;

function show(reduced = false) {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: reduced && query.includes("reduced-motion"),
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
  act(() =>
    root.render(
      <NavPrefsProvider>
        <SolvingSection />
      </NavPrefsProvider>,
    ),
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const board = () =>
  host.querySelector('[aria-labelledby="solving-board-title"]')!;
const picture = () => board().querySelector("svg[role=img]")!;
const toggle = () =>
  act(() => (board().querySelector("[role=switch]") as HTMLElement).click());
const replay = () =>
  board().querySelector(`button[aria-label="${COPY.replay}"]`);
const squares = (sel: string) =>
  [...picture().querySelectorAll(sel)].map((el) =>
    Number(el.getAttribute("data-square")),
  );
const named = () => picture().getAttribute("data-named");
const friends = () => picture().getAttribute("data-friends");
const leg = () => picture().getAttribute("data-leg");
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe("what is drawn, and nothing else", () => {
  it("is the facts: every square, the word, the friends by colour, you, one number, one clue", () => {
    show();
    const { grid, named: word } = MAKE_ROOM;
    expect(squares("[data-square]")).toHaveLength(grid.columns * grid.rows);
    expect(squares('[data-part="named"]')).toEqual([...word.squares]);
    expect(
      [...picture().querySelectorAll("circle")].map((c) =>
        c.getAttribute("data-friend"),
      ),
    ).toEqual(MAKE_ROOM.friends.map((f) => f.color));
    expect(squares('[data-part="friend"]')).toEqual(
      MAKE_ROOM.friends.map((f) => f.square),
    );
    expect(
      picture().querySelector("[data-you]")!.getAttribute("data-you"),
    ).toBe(String(MAKE_ROOM.you));
    expect(
      [...picture().querySelectorAll("text")].map((t) => t.textContent),
    ).toEqual([String(word.number), MAKE_ROOM.clue]);
    expect(
      picture().querySelectorAll("rect, circle, text, path, image"),
    ).toHaveLength(grid.columns * grid.rows + 3 + 1 + 2);
  });

  it("leads the Board section, over the switch, with its spoken form for each value", () => {
    show();
    expect(board().querySelector("h3")!.textContent).toBe(COPY.board.title);
    expect(picture().getAttribute("aria-label")).toBe(
      COPY.board.makeRoom.pictureOn,
    );
    toggle();
    expect(picture().getAttribute("aria-label")).toBe(
      COPY.board.makeRoom.pictureOff,
    );
  });
});

describe("the switch moves the picture", () => {
  it("at once, by the leg of the value it went to, and stores the choice", () => {
    show();
    expect([named(), friends()]).toEqual(["full", "faint"]);
    toggle();
    expect([named(), friends(), leg()]).toEqual(["light", "strong", "off"]);
    expect(window.localStorage.getItem(KEY)).toBe("0");
    wait(50);
    toggle();
    expect([named(), friends(), leg()]).toEqual(["full", "faint", "on"]);
    expect(window.localStorage.getItem(KEY)).toBe("1");
  });

  it("reads the stored choice", () => {
    window.localStorage.setItem(KEY, "0");
    show();
    expect(named()).toBe("light");
  });

  it("ends a Replay that is under way, on the finished picture", () => {
    show();
    act(() => (replay() as HTMLElement).click());
    wait(650);
    expect(named()).toBe("light");
    toggle();
    expect([named(), friends(), leg()]).toEqual(["light", "strong", "off"]);
    toggle();
    wait(5000);
    expect([named(), friends()]).toEqual(["full", "faint"]);
  });
});

describe("Replay", () => {
  it("is an icon with a spoken name, and plays landing on the clue once", () => {
    show();
    expect(replay()!.textContent).toBe("");
    act(() => (replay() as HTMLElement).click());
    const you = () =>
      picture().querySelector("[data-you]")!.getAttribute("data-you");
    const clue = () => picture().textContent!.includes(MAKE_ROOM.clue);
    expect([you(), clue(), named(), friends(), leg()]).toEqual([
      String(MAKE_ROOM.before),
      false,
      "plain",
      "strong",
      null,
    ]);
    wait(600);
    expect([you(), clue(), named(), friends(), leg()]).toEqual([
      String(MAKE_ROOM.you),
      true,
      "light",
      "strong",
      null,
    ]);
    wait(300);
    expect([named(), friends(), leg()]).toEqual(["full", "faint", "on"]);
    wait(5000);
    expect([named(), friends()]).toEqual(["full", "faint"]);
  });

  it("pressed again, starts again from the beginning", () => {
    show();
    act(() => (replay() as HTMLElement).click());
    wait(500);
    act(() => (replay() as HTMLElement).click());
    wait(500);
    expect(named()).toBe("plain");
    wait(100);
    expect(named()).toBe("light");
  });

  it("off, the light tint is where it ends", () => {
    show();
    toggle();
    act(() => (replay() as HTMLElement).click());
    wait(600);
    expect([named(), friends()]).toEqual(["light", "strong"]);
    wait(5000);
    expect([named(), friends()]).toEqual(["light", "strong"]);
  });
});

describe("reduced motion", () => {
  it("has no Replay, and the switch cuts", () => {
    show(true);
    expect(replay()).toBeNull();
    toggle();
    expect([named(), leg()]).toEqual(["light", null]);
  });
});
