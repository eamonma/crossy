// @vitest-environment happy-dom
// The ending on the board: what covers what, when it steps aside, what is spoken, and the way out of it.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import { computeLayout } from "../../domain/layout";
import type { Puzzle } from "../../domain/types";
import { PLAIN_GRID_KEY, setPlainGrid } from "../plainGrid";
import { EndingPlay, EndingRest } from "./EndingBoard";
import {
  EndingProvider,
  EndingWords,
  useEndingShow,
  useEndingUp,
} from "./EndingProvider";
import { gif } from "./films.test-util";
import { SETTLE_MS } from "./show";
import type { EndingShow } from "./show";
import { stepBack } from "./StripBoard";
import { SkipEnding } from "./SkipEnding";
import { ENDING_SOUND_KEY, useEndingSound } from "./sound/webSound";
import { EndingLayer } from "./EndingLayer";
import { recordCanvases } from "../drawn/canvas.test-util";

const [cols, rows] = [4, 3];
const puzzle: Puzzle = {
  cols,
  rows,
  blocks: new Set([3]),
  circles: new Set(),
  wrong: new Set(),
  ...computeLayout(cols, rows, new Set([3])),
};
const letters = new Map([[0, "A"]]);
const LAYER = {
  picture: "e4".repeat(32),
  alt: "A heron lands",
  frame: { x: -0.5, y: 0, w: 5, h: 3 },
  over: true,
};
const FILM = gif(
  4,
  4,
  [1, 2, 3].map(() => ({ x: 0, y: 0, w: 4, h: 4, cs: 100 })),
);

let root: Root;
let host: HTMLElement;
let show: EndingShow;
let keys: string[];
let tvInRoom: boolean;
const onKey = (e: KeyboardEvent): number => keys.push(e.key);
beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  setPlainGrid(false);
  keys = [];
  tvInRoom = false;
  vi.stubGlobal("createImageBitmap", () =>
    Promise.resolve({ width: 4, height: 4 }),
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage: () => {},
    clearRect: () => {},
  } as unknown as RenderingContext);
  host = document.body.appendChild(document.createElement("div"));
  document.body.addEventListener("keydown", onKey);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.removeEventListener("keydown", onKey);
  window.removeEventListener("keydown", onKey, true);
  localStorage.removeItem(PLAIN_GRID_KEY);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function Room({ aside }: { aside: boolean }) {
  show = useEndingShow()!;
  useEndingSound(tvInRoom);
  return (
    <>
      <div data-solve>
        <EndingPlay puzzle={puzzle} letters={letters} />
        <EndingLayer puzzle={puzzle} letters={letters} />
      </div>
      <div data-rest data-up={useEndingUp(aside) || undefined}>
        <EndingRest puzzle={puzzle} letters={letters} aside={aside} />
      </div>
      <SkipEnding />
      <EndingWords />
    </>
  );
}
const draw = (
  layers: readonly object[] = [LAYER],
  aside = false,
  body: object = { art: layers },
) =>
  act(async () =>
    root.render(
      <EndingProvider
        ask={() => Promise.resolve(Response.json(body))}
        read={() => Promise.resolve(new Response(new Blob([FILM])))}
        grid={puzzle}
      >
        <Room aside={aside} />
      </EndingProvider>,
    ),
  );
const pass = (ms: number) =>
  act(() => new Promise<void>((done) => setTimeout(done, ms)));
const on = (where: "solve" | "rest") =>
  host.querySelector(`[data-${where}] .ending[data-shown]`);
const words = () => host.querySelector("[data-ending-words]")?.textContent;
const skip = () =>
  [...host.querySelectorAll("button")].find(
    (button) => button.textContent === Copy.solve.ending.skip,
  );
const press = (key: string) =>
  act(() => {
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
  });

describe("an ending on the board", () => {
  it("plays over the solve, says its words once, and is not on the finished board until asked for", async () => {
    await draw();
    act(() => show.begin(Date.now(), false));
    expect(on("solve")).toBeNull();
    // Heard as the finished room hears them: on the window, first, and from after the finish.
    document.body.removeEventListener("keydown", onKey);
    window.addEventListener("keydown", onKey, true);
    press(" ");
    expect(keys).toEqual([]);
    await pass(550);
    expect(on("solve")).not.toBeNull();
    expect(on("rest")).toBeNull();
    // The whole of it is a picture to a screen reader, which hears the maker's words.
    expect(on("solve")!.getAttribute("aria-hidden")).toBe("true");
    expect(words()).toBe("A heron lands");
    expect(skip()?.getAttribute("aria-keyshortcuts")).toBe("Escape");

    // What is typed goes nowhere, and Escape is the way out.
    press("Q");
    press(" ");
    expect(keys).toEqual([]);
    expect(show.view().over).toBeNull();
    press("Escape");
    expect(show.view().over).not.toBeNull();
    await pass(30);
    expect(skip()).toBeUndefined();
    expect(on("rest")).toBeNull();
    press("Q");
    expect(keys).toEqual(["Q"]);

    act(() => show.replay());
    await pass(50);
    expect(on("rest")).not.toBeNull();
    act(() => skip()!.click());
    expect(skip()).toBeUndefined();
    expect(on("rest")).toBeNull();
    expect(words()).toBe("A heron lands");
  });

  it("asked for again, it steps aside for good when the board shows something else", async () => {
    await draw();
    act(() => show.begin(null, false));
    await pass(50);
    expect(host.querySelector(".ending")).toBeNull();
    act(() => show.replay());
    await pass(50);
    expect(on("rest")).not.toBeNull();
    await draw([LAYER], true);
    expect(on("rest")).toBeNull();
    expect(show.view().again).toBe(false);
    await draw([LAYER], false);
    expect(on("rest")).toBeNull();
  });

  it("lies under the letters or over them, as its maker said", async () => {
    await draw([LAYER, { ...LAYER, over: undefined, alt: null }]);
    act(() => show.begin(null, false));
    await pass(50);
    act(() => show.replay());
    await pass(50);
    const order = [
      ...on("rest")!.querySelectorAll("canvas, .ending-veil, .board"),
    ].map((el) => el.getAttribute("class")!.split(" ")[0]);
    expect(order).toEqual([
      "ending-picture",
      "ending-veil",
      "board",
      "ending-picture",
    ]);
    // Letters over a picture stand on a rim of the square's own colour, as they do while solving.
    expect(on("rest")!.querySelectorAll("[data-over-art]")).toHaveLength(11);
    expect(words()).toBe(`A heron lands ${Copy.solve.ending.picture}`);
  });

  it("with Plain grid there is none, and nothing is said", async () => {
    setPlainGrid(true);
    await draw();
    act(() => show.begin(Date.now(), false));
    await pass(550);
    expect(host.querySelector(".ending")).toBeNull();
    expect(words()).toBe("");
    await act(async () => setPlainGrid(false));
    act(() => show.replay());
    await pass(50);
    expect(on("rest")).not.toBeNull();
  });
});

describe("a strip of boards (PROTOCOL.md section 12, 'Playing one')", () => {
  const river = {
    box: [0, 0, 400, 300],
    paths: ["M0 0 L400 0 L400 300 Z"],
    marks: [{ path: 0, size: [0, 1] }],
  };
  const bird = { ...river, marks: [{ path: 0 }] };
  const frame = { x: 0, y: 0, w: 4, h: 3 };
  const inks = (ink: string) => ({ day: [ink], night: [ink] });
  const STRIP = {
    things: [
      { id: "a", drawing: river },
      { id: "b", drawing: bird, over: "letters" },
    ],
    boards: [
      { things: { a: { shown: 1, frame, colors: inks("#14657a") } } },
      {
        ms: 300,
        hold: 300,
        things: {
          a: { state: 1, alt: "The river is over its banks" },
          b: { shown: 1, frame, colors: inks("#f9a825"), alt: "A heron" },
        },
        lit: { cells: [0], line: "AHA" },
      },
    ],
  };
  const play = () => draw([], false, { art: [], strip: STRIP });
  const layer = () => host.querySelector("[data-solve] .ending");
  const letterOf = (cell: number) =>
    layer()!.querySelector<SVGElement>(`[data-letters="${cell}"]`)!;

  it("plays over the solve, the letters between what lies under them and over, and goes before the finish", async () => {
    const done = recordCanvases();
    await play();
    act(() => show.begin(Date.now(), false));
    await pass(60);
    // Ready and out of sight while the last letter settles.
    expect(layer()!.hasAttribute("data-shown")).toBe(false);
    await pass(SETTLE_MS + 40);
    expect(layer()!.getAttribute("data-layer")).toBe("playing");
    const [under, over, top] = [...layer()!.querySelectorAll("canvas")];
    expect(under!.nextElementSibling!.classList).toContain("board");
    await pass(330);
    const inksOn = (on: unknown) =>
      new Set(done.filter((one) => one.on === on).map((one) => one.with));
    expect(inksOn(under)).toContain("#14657a");
    expect(inksOn(under)).not.toContain("#f9a825");
    expect(inksOn(top)).toContain("#f9a825");
    // The letter that shines is drawn with its light, and the board's own is not under it.
    expect(
      done.some(
        ({ on, what, args }) =>
          on === over && what === "fillText" && args[0] === "A",
      ),
    ).toBe(true);
    expect(letterOf(0).style.visibility).toBe("hidden");
    await pass(330);
    expect(layer()!.getAttribute("data-layer")).toBe("going");
    expect(show.view().over).not.toBeNull();
  });

  it("its last board is said once, the lowest first, and then what its letters spell", async () => {
    recordCanvases();
    await play();
    act(() => show.begin(Date.now(), false));
    await pass(SETTLE_MS + 60);
    expect(words()).toBe("The river is over its banks A heron AHA");
    act(() => show.skip());
    act(() => show.replay());
    await pass(40);
    expect(words()).toBe("The river is over its banks A heron AHA");
  });

  it("can be skipped, and asked for again over the finished board", async () => {
    recordCanvases();
    await play();
    act(() => show.begin(Date.now(), false));
    await pass(SETTLE_MS + 60);
    press("Escape");
    expect(layer()!.getAttribute("data-layer")).toBe("going");
    act(() => show.replay());
    await pass(40);
    expect(on("rest")!.getAttribute("data-layer")).toBe("playing");
  });

  it("is taken off at once by somebody who wants a plain grid after all", async () => {
    recordCanvases();
    await play();
    act(() => show.begin(Date.now(), false));
    await pass(SETTLE_MS + 60);
    expect(layer()).not.toBeNull();
    act(() => setPlainGrid(true));
    expect(layer()).toBeNull();
    expect(show.view().over).not.toBeNull();
  });

  it("with less motion it is the last board from its first moment, though the first was drawn to be ready", async () => {
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query) =>
        ({
          matches: query.includes("reduced-motion"),
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    );
    const done = recordCanvases();
    await play();
    act(() => show.begin(Date.now(), false));
    await pass(SETTLE_MS - 100);
    expect(done.some((one) => one.with === "#14657a")).toBe(false);
    await pass(200);
    expect(layer()!.hasAttribute("data-held")).toBe(true);
    const inksOf = (sheet: unknown) =>
      done.filter(({ on }) => on === sheet).map((one) => one.with);
    const [under, , top] = [...layer()!.querySelectorAll("canvas")];
    expect(inksOf(under)).toContain("#14657a");
    expect(inksOf(top)).toContain("#f9a825");
  });

  it("with Plain grid there is none", async () => {
    recordCanvases();
    setPlainGrid(true);
    await play();
    act(() => show.begin(Date.now(), false));
    await pass(SETTLE_MS + 60);
    expect(layer()).toBeNull();
    expect(words()).toBe("");
  });
});

describe("a show on the board (PROTOCOL.md section 12, 'A show')", () => {
  const SHOW = {
    props: [],
    events: [
      { at: 0.1, for: 0.2, who: ["letter 0 0"], by: [1, 1] },
      { at: 0.1, for: 0.1, who: ["square 0 3"], eyes: 1, size: 1.5 },
      { at: 0.3, sound: "pop" },
    ],
    home: 1,
    still: 0.5,
  };
  const play = () => draw([], false, { art: [], show: SHOW });
  const layer = () => host.querySelector("[data-solve] .ending");
  const sound = () =>
    host.querySelector<HTMLButtonElement>("[data-ending-sound]");
  const lessMotion = () =>
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query) =>
        ({
          matches: query.includes("reduced-motion"),
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    );

  it("lies over the solve with the room's own board under it, is said once, and goes with the finish", async () => {
    const done = recordCanvases();
    await play();
    act(() => show.begin(Date.now(), false));
    await pass(60);
    expect(layer()!.hasAttribute("data-shown")).toBe(false);
    await pass(SETTLE_MS + 40);
    expect(layer()!.getAttribute("data-layer")).toBe("playing");
    expect(layer()!.querySelector("svg.board [data-letters]")).not.toBeNull();
    expect(words()).toBe(Copy.solve.ending.show);
    await pass(300);
    const top = layer()!.querySelectorAll("canvas")[1];
    expect(done.some(({ on, what }) => on === top && what === "fillText")).toBe(
      true,
    );
    await pass(1650);
    expect(layer()!.getAttribute("data-layer")).toBe("going");
    // It was played whole, so it goes in the finish's own wave.
    expect(layer()!.hasAttribute("data-cut")).toBe(false);
  });

  it("skipped with a square awake, what is left of it is taken away before Crosstopher wakes", async () => {
    recordCanvases();
    await play();
    act(() => show.begin(Date.now(), false));
    await pass(SETTLE_MS + 300);
    press("Escape");
    expect(layer()!.getAttribute("data-layer")).toBe("going");
    expect(layer()!.hasAttribute("data-cut")).toBe(true);
  });

  it("with less motion it holds the moment that the show names, and has no sound to turn on", async () => {
    lessMotion();
    const done = recordCanvases();
    await play();
    act(() => show.begin(Date.now(), false));
    await pass(SETTLE_MS + 60);
    expect(layer()!.hasAttribute("data-held")).toBe(true);
    expect(skip()).toBeDefined();
    expect(sound()).toBeNull();
    const top = layer()!.querySelectorAll("canvas")[1];
    expect(
      done.filter(({ on }) => on === top).map((one) => one.with),
    ).toContain("#f1ede2");
  });

  it("its sounds are off until somebody turns them on, nothing is fetched or opened before, and it is remembered", async () => {
    recordCanvases();
    const opened = vi.fn();
    const fetched = vi.fn(() => Promise.reject(new Error("no line")));
    const node = () => ({
      gain: { value: 1, setTargetAtTime: () => {} },
      connect: (to: unknown) => to,
      disconnect: () => {},
    });
    vi.stubGlobal(
      "AudioContext",
      class {
        constructor() {
          opened();
        }
        resume = () => Promise.resolve();
        suspend = () => Promise.resolve();
        sampleRate = 8000;
        createBuffer = () => ({ copyToChannel: () => {} });
        createConvolver = () => node();
        createGain = () => node();
      },
    );
    vi.stubGlobal("fetch", fetched);
    await play();
    act(() => show.begin(Date.now(), false));
    await pass(SETTLE_MS + 60);
    expect(sound()!.textContent).toBe(Copy.solve.ending.soundOn);
    expect(opened).not.toHaveBeenCalled();
    expect(fetched).not.toHaveBeenCalled();
    act(() => sound()!.click());
    expect(sound()!.textContent).toBe(Copy.solve.ending.soundOff);
    expect(localStorage.getItem(ENDING_SOUND_KEY)).toBe("1");
    expect(opened).toHaveBeenCalledTimes(1);
    act(() => sound()!.click());
    expect(localStorage.getItem(ENDING_SOUND_KEY)).toBe("0");
  });

  it("with a TV in the room, which plays them for everybody, there is no switch", async () => {
    recordCanvases();
    tvInRoom = true;
    await play();
    act(() => show.begin(Date.now(), true));
    await pass(SETTLE_MS + 60);
    expect(skip()).toBeDefined();
    expect(sound()).toBeNull();
  });

  it("a picture has no sounds, and no switch for them", async () => {
    recordCanvases();
    await draw([LAYER]);
    act(() => show.begin(Date.now(), false));
    await pass(SETTLE_MS + 100);
    expect(skip()).toBeDefined();
    expect(sound()).toBeNull();
  });
});

describe("how far the board steps back", () => {
  const GRID = { cols: 15, rows: 15 };
  it("not at all where all of it is in sight already", () => {
    expect(stepBack(300, GRID, [0, 0, 0, 0], [0, 0, 0, 0])).toBeNull();
    expect(stepBack(300, GRID, [2, 0, 0, 0], [60, 0, 0, 0])).toBeNull();
  });
  it("down the page first, as large as it was, where there is room under it", () => {
    expect(stepBack(300, GRID, [5, 0, 0, 0], [40, 0, 200, 0])).toBe(
      "translate(0.00px, 70.00px) scale(1.0000)",
    );
  });
  it("and then smaller, until the top of it and the foot are both in sight", () => {
    const said = stepBack(300, GRID, [5, 0, 0, 0], [40, 0, 10, 0])!;
    const [, y, size] = /, (.+)px\) scale\((.+)\)/.exec(said)!.map(Number);
    expect(size).toBeCloseTo(330 / 400, 3);
    expect(y! - 100 * size!).toBeCloseTo(-30, 1);
    expect(y! + 300 * size!).toBeCloseTo(300, 1);
  });
});
