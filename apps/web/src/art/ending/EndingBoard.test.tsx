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
import type { EndingShow } from "./show";
import { SkipEnding } from "./SkipEnding";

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
const onKey = (e: KeyboardEvent): number => keys.push(e.key);
beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  setPlainGrid(false);
  keys = [];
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
  return (
    <>
      <div data-solve>
        <EndingPlay puzzle={puzzle} letters={letters} />
      </div>
      <div data-rest data-up={useEndingUp(aside) || undefined}>
        <EndingRest puzzle={puzzle} letters={letters} aside={aside} />
      </div>
      <SkipEnding />
      <EndingWords />
    </>
  );
}
const draw = (layers: readonly object[] = [LAYER], aside = false) =>
  act(async () =>
    root.render(
      <EndingProvider
        ask={() => Promise.resolve(Response.json({ art: layers }))}
        read={() => Promise.resolve(new Response(new Blob([FILM])))}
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
