// @vitest-environment happy-dom
// The titles at the finish are a ceremony (owner ruling 2026-12-19, ENDGAME-SURFACE.md 2.8 rule 21):
// on a page that saw the finish land, nobody taps or presses Escape out of it, the page does not
// scroll, and nothing behind it can be reached until it is over, on a stage and on a quiet phone
// alike, under reduced motion too. A room opened afterwards plays nothing by itself; Play again is a
// person rewatching and can be stepped out of. A screen that catches up after the ceremony is over
// never starts it.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { endgameFixture } from "../../demo/endgameFixtures";
import { fixtureTitles } from "../../demo/titlesFixture";
import { sayTitles } from "./reader";
import { TitlesReveal } from "./TitlesReveal";
import type { TitlesRevealProps } from "./TitlesReveal";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const fixture = endgameFixture("four");
const titles = sayTitles(fixtureTitles(fixture));
const cast = fixture.members.map((m) => m.userId);
const names = new Map(fixture.members.map((m) => [m.userId, m.name]));

let ms = 1_000_000;
let frames: FrameRequestCallback[] = [];
let behind: HTMLButtonElement;
let host: HTMLDivElement;
let root: Root;
let done: ReturnType<typeof vi.fn>;
let heard: string[];
const hear = (e: KeyboardEvent) => heard.push(e.key);

beforeEach(() => {
  ms = 1_000_000;
  frames = [];
  heard = [];
  vi.spyOn(Date, "now").mockImplementation(() => ms);
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    frames.push(cb);
    return frames.length;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {});
  vi.stubGlobal("navigator", { ...navigator, vibrate: () => true });
  // The room behind the reveal: a control in it, and a key handler on the window.
  behind = document.createElement("button");
  behind.textContent = "Play the solve";
  document.body.append(behind);
  window.addEventListener("keydown", hear);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  done = vi.fn();
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  behind.remove();
  window.removeEventListener("keydown", hear);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function render(over: Partial<TitlesRevealProps> = {}): void {
  const props: TitlesRevealProps = {
    titles,
    ready: true,
    live: true,
    tvInRoom: false,
    self: cast[0] ?? null,
    solo: false,
    cast,
    puzzle: fixture.puzzle,
    letters: fixture.letters,
    writers: null,
    nameOf: (id) => names.get(id) ?? id,
    colorOf: () => "red",
    reduced: false,
    onDone: done,
    ...over,
  };
  act(() => root.render(<TitlesReveal {...props} />));
}

/** Move the wall clock on and run the frames that were waiting. */
function at(seconds: number): void {
  ms = 1_000_000 + seconds * 1000;
  act(() => {
    const due = frames;
    frames = [];
    for (const cb of due) cb(ms);
  });
}

const stage = () => host.querySelector("[data-testid=titles-reveal]");
const press = (key: string) =>
  act(() => {
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
  });
const held = () =>
  behind.hasAttribute("inert") &&
  document.documentElement.style.overflow === "hidden";

describe("the ceremony at a live finish", () => {
  it("cannot be tapped or pressed away, and holds the page until it is over", () => {
    render();
    at(8);
    expect(stage()).not.toBeNull();
    act(() => (stage() as HTMLElement).click());
    press("Escape");
    at(9);
    expect(stage()).not.toBeNull();
    expect(done).not.toHaveBeenCalled();
    // Nothing behind it is reachable: the room is inert, the page does not scroll, and no key gets
    // through to the room's own handlers.
    expect(held()).toBe(true);
    press(" ");
    press("ArrowDown");
    expect(heard).toEqual([]);
    // Over, it lets the page go.
    at(600);
    at(601);
    expect(stage()).toBeNull();
    expect(done).toHaveBeenCalledTimes(1);
    expect(behind.hasAttribute("inert")).toBe(false);
    expect(document.documentElement.style.overflow).toBe("");
    press(" ");
    expect(heard).toEqual([" "]);
  });

  it("holds the quiet phone just the same while the TV stages it", () => {
    render({ tvInRoom: true });
    at(2);
    expect(stage()).toBeNull();
    expect(host.querySelector("[aria-live]")).not.toBeNull();
    expect(held()).toBe(true);
    press("Escape");
    expect(heard).toEqual([]);
    at(600);
    at(601);
    expect(held()).toBe(false);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("under reduced motion plays the same sequence, still not to be stepped out of", () => {
    render({ reduced: true });
    at(8);
    act(() => (stage() as HTMLElement).click());
    press("Escape");
    at(9);
    expect(stage()).not.toBeNull();
    expect(held()).toBe(true);
  });

  it("says each title to a screen reader as it lands, on a stage and on a quiet phone", () => {
    const first = titles[0]!.name;
    // Whoever's page it is, named or not.
    for (const tvInRoom of [false, true]) {
      render({ tvInRoom, self: "nobody" });
      let said = "";
      for (let s = 0; s < 40 && !said.includes(first); s += 0.25) {
        at(s);
        said = [...host.querySelectorAll("[aria-live]")]
          .map((n) => n.textContent ?? "")
          .join(" ");
      }
      expect(said).toContain(first);
      act(() => root.unmount());
      root = createRoot(host);
    }
  });

  it("never starts on a screen that catches up once it is over: it is the moment of finish", () => {
    render({ finishAt: 1_000_000 - 10 * 60 * 1000 });
    at(0);
    at(0.1);
    expect(stage()).toBeNull();
    expect(held()).toBe(false);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("a room with no titles, or titles that never came, shows nothing and holds nothing", () => {
    render({ titles: [] });
    at(1);
    expect(host.innerHTML).toBe("");
    expect(held()).toBe(false);
    expect(done).toHaveBeenCalledTimes(1);
  });
});

describe("afterwards", () => {
  it("opening a finished room never plays the reveal by itself", () => {
    for (const tvInRoom of [false, true]) {
      render({ live: false, tvInRoom });
      at(8);
      expect(host.innerHTML).toBe("");
      expect(held()).toBe(false);
    }
    expect(done).toHaveBeenCalled();
  });

  it("Play again is a person rewatching: a tap or Escape steps out, and the page stays theirs", () => {
    render({ live: false, again: true });
    at(4);
    expect(stage()).not.toBeNull();
    expect(held()).toBe(false);
    act(() => (stage() as HTMLElement).click());
    at(4.1);
    expect(stage()).toBeNull();
    expect(done).toHaveBeenCalledTimes(1);

    act(() => root.unmount());
    root = createRoot(host);
    render({ live: false, again: true });
    at(4);
    expect(stage()).not.toBeNull();
    press("Escape");
    at(4.1);
    expect(stage()).toBeNull();
  });
});
