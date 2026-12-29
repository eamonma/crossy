// @vitest-environment happy-dom
// Whose a scroll is (design/post-game/ENDGAME-SURFACE.md 2.4). The browser scrolls the log for a person, and it
// scrolls the log by itself: it keeps to a stop when what is on the page changes size. Only a wheel, a finger that
// travels, a mouse or a key is a hand, and only a hand is told to the room. The layout is made up here: each row
// is 50 px and the page shows ten of them.
import { act, useMemo, useRef } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { endgameFixture } from "../demo/endgameFixtures";
import type { ColumnGeometry } from "./columnGeometry";
import { buildPlayLog } from "./playLog";
import { EndgamePlayer } from "./player";
import { EngineContext } from "./playerContext";
import type { Touch } from "./playerHandle";
import { useLogScroll } from "./useLogScroll";

const ROW = 50;
const PAGE = 500;
const g = { line: 250, foot: 60, pitch: ROW } as unknown as ColumnGeometry;

let ms = 1000;
let queued: FrameRequestCallback[] = [];
/** Run `seconds` at 60 frames a second: the player's frames, and the timers with them. */
function run(seconds: number): void {
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    ms += 1000 / 60;
    vi.advanceTimersByTime(1000 / 60);
    const due = queued;
    queued = [];
    for (const cb of due) cb(ms);
  }
}

/** The one element a style of layout is asked of: rows by their place, what follows by its height. */
let follows = 0;
let rowCount = 0;
const sizes: Record<string, (el: HTMLElement) => number> = {
  offsetHeight: (el) =>
    el.className === "ec-row" ? ROW : el.className === "ec-tail" ? follows : 0,
  offsetTop: (el) =>
    el.className === "ec-row"
      ? ROW * Array.from(el.parentElement!.children).indexOf(el)
      : el.className === "ec-tail"
        ? ROW * rowCount
        : 0,
  clientHeight: () => PAGE,
  scrollHeight: () => 100_000,
};

let root: Root;
let host: HTMLElement;
let engine: EndgamePlayer;
let touches: Touch[];

function Page({ laid }: { laid: number }) {
  const page = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const tail = useRef<HTMLDivElement>(null);
  const head = useRef(0);
  const risen = useRef(0);
  // A new list each time something on the page changes size: it is measured again.
  const rows = useMemo(() => [laid], [laid]);
  useLogScroll({ g, page, content, tail, head, risen, rows, said: () => null });
  return (
    <div ref={page} className="ec-page">
      <div ref={content} className="ec-rows">
        <div className="ec-log">
          {engine.rows.map((_, i) => (
            <div key={i} className="ec-row" />
          ))}
        </div>
        <div ref={tail} className="ec-tail" />
      </div>
    </div>
  );
}
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
const draw = (laid: number) =>
  act(async () =>
    root.render(
      <EngineContext.Provider value={engine}>
        <Page laid={laid} />
      </EngineContext.Provider>,
    ),
  );
const page = () => host.querySelector<HTMLElement>(".ec-page")!;
/** The browser scrolled the page there, whoever asked. */
const scrollTo = (top: number) => {
  page().scrollTop = top;
  page().dispatchEvent(new Event("scroll"));
};
const fire = (type: string, init: object = {}) =>
  page().dispatchEvent(Object.assign(new Event(type, { bubbles: true }), init));

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  ms = 1000;
  queued = [];
  follows = 0;
  vi.spyOn(performance, "now").mockImplementation(() => ms);
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) =>
    queued.push(cb),
  );
  vi.stubGlobal("cancelAnimationFrame", () => undefined);
  for (const [name, of] of Object.entries(sizes))
    vi.spyOn(
      HTMLElement.prototype,
      name as "offsetTop",
      "get",
    ).mockImplementation(function (this: HTMLElement) {
      return of(this);
    });
  const f = endgameFixture("two");
  engine = new EndgamePlayer(
    {
      puzzle: f.puzzle,
      members: f.members,
      log: buildPlayLog(f.keystrokes),
      finished: f.keystrokes.rows,
      picks: f.picks,
      words: [...f.puzzle.acrossClues, ...f.puzzle.downClues],
    },
    false,
    () => {},
  );
  rowCount = engine.rows.length;
  engine.start();
  touches = [];
  engine.handle.subscribe((t) => {
    if (t !== null) touches.push(t);
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await draw(0);
  // A smooth scroll that the page asks for itself is there by the next frame.
  Object.assign(page(), {
    scrollTo: (to: { top: number }) =>
      requestAnimationFrame(() => scrollTo(to.top)),
  });
  // The finished board, at rest.
  run(2);
  expect(engine.atRestOnFinish()).toBe(true);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  engine.stop();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("a scroll that nobody asked for", () => {
  it("is no hand, however long after the page last changed: nothing is told and the board stays finished", () => {
    for (const wait of [0, 0.3, 2]) {
      run(wait);
      scrollTo(page().scrollTop - 2 * ROW);
      run(1);
      expect(touches).toEqual([]);
      expect(engine.atRestOnFinish()).toBe(true);
    }
  });

  it("is no hand while the room's replay plays, and play goes on", () => {
    engine.handle.seek(0, false);
    engine.handle.play();
    run(2);
    scrollTo(page().scrollTop + 3 * ROW);
    run(0.5);
    expect(touches).toEqual([]);
    expect(engine.handle.state).toBe("playing");
  });

  it("is not asked for by a finger that only pressed", () => {
    fire("touchstart", { touches: [{}] });
    scrollTo(page().scrollTop - 2 * ROW);
    fire("touchend", { touches: [] });
    run(1);
    expect(touches).toEqual([]);
  });

  it("does not come of what follows the finish arriving: the snap is off until the page stands where it may rest", async () => {
    const before = page().scrollTop;
    expect(page().hasAttribute("data-driven")).toBe(false);
    follows = 300;
    await draw(1);
    // Finished board rests further up now, and the page is not there yet.
    expect(page().scrollTop).toBe(before);
    expect(page().hasAttribute("data-driven")).toBe(true);
    run(2);
    expect(page().scrollTop).toBeGreaterThan(before);
    expect(page().hasAttribute("data-driven")).toBe(false);
    expect(touches).toEqual([]);
  });
});

describe("a hand", () => {
  const kinds = () => touches.map((t) => t.kind);
  const asks: Record<string, () => void> = {
    "a wheel": () => fire("wheel", { deltaY: -100 }),
    "a key": () => fire("keydown", { key: "PageUp" }),
    // A flick over before a busy page has heard of any scroll.
    "a finger that travelled": () => {
      fire("touchstart", { touches: [{}] });
      fire("touchmove", { touches: [{}] });
      fire("touchend", { touches: [] });
    },
    "the middle button's own scrolling": () => fire("mousedown", { button: 1 }),
  };
  for (const [name, ask] of Object.entries(asks))
    it(`${name} takes the log from the finished board, and lets go once`, () => {
      ask();
      run(0.05);
      const from = page().scrollTop;
      scrollTo(from - ROW);
      scrollTo(from - 3 * ROW);
      expect(new Set(kinds())).toEqual(new Set(["scrub"]));
      run(1);
      expect(kinds().filter((k) => k !== "scrub")).toEqual(["release"]);
      expect(engine.handle.row).toBe(engine.rows.length - 4);
    });

  it("is not let go while its scroll is still running: a page that draws nothing for a while is only busy", () => {
    fire("wheel", { deltaY: -120 });
    run(0.05);
    const from = page().scrollTop;
    scrollTo(from - 0.1 * ROW);
    // Half a second in which one frame is drawn, and the scroll goes on after it.
    ms += 500;
    vi.advanceTimersByTime(500);
    run(1 / 60);
    scrollTo(from - 2 * ROW);
    run(1);
    expect(kinds().filter((k) => k !== "scrub")).toEqual(["release"]);
    expect(engine.handle.row).toBe(engine.rows.length - 3);
  });

  it("is not let go by the end of a scroll that was the player's", () => {
    fire("wheel", { deltaY: -120 });
    run(0.05);
    const from = page().scrollTop;
    scrollTo(from - 0.1 * ROW);
    fire("scrollend");
    run(1 / 60);
    scrollTo(from - 2 * ROW);
    run(1);
    expect(kinds().filter((k) => k !== "scrub")).toEqual(["release"]);
    expect(engine.handle.row).toBe(engine.rows.length - 3);
  });

  // Play on its last row, holding the finished board, with what follows the finish under it.
  const playToTheEnd = async () => {
    follows = 300;
    await draw(1);
    run(1);
    const end = engine.rows.length - 1;
    engine.handle.seek(end - 1, false);
    engine.handle.play();
    for (let i = 0; i < 3000 && engine.frame().y < end; i++) run(1 / 60);
    // Long enough for the last row to have come down to the line, and well within the hold.
    run(1);
    expect(engine.handle.state).toBe("playing");
    expect(engine.frame().y).toBe(end);
    return end;
  };

  it("that meets play on its last row and goes back up is one hand", async () => {
    const end = await playToTheEnd();
    fire("wheel", { deltaY: -120 });
    expect(touches).toEqual([{ kind: "scrub", row: end }]);
    run(0.05);
    const from = page().scrollTop;
    scrollTo(from - ROW);
    scrollTo(from - 2 * ROW);
    run(1);
    expect(kinds().filter((k) => k !== "scrub")).toEqual(["release"]);
    expect(engine.handle.row).toBe(end - 2);
  });

  it("that meets play on its last row and goes on down is one hand, and the board is finished at once", async () => {
    const end = await playToTheEnd();
    fire("wheel", { deltaY: 120 });
    run(0.05);
    // Past where Finished board rests: into what follows it.
    scrollTo(parseFloat(page().style.getPropertyValue("--home")) + ROW);
    expect(engine.atRestOnFinish()).toBe(true);
    run(1);
    expect(touches).toEqual([
      { kind: "scrub", row: end },
      { kind: "release", row: end, state: "paused" },
    ]);
  });

  it("that meets play on its last row and moves nothing is one hand", async () => {
    const end = await playToTheEnd();
    fire("wheel", { deltaY: 20 });
    run(1.5);
    expect(touches).toEqual([
      { kind: "scrub", row: end },
      { kind: "release", row: end, state: "paused" },
    ]);
    expect(engine.atRestOnFinish()).toBe(true);
  });
});
