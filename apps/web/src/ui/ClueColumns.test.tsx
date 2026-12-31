// @vitest-environment happy-dom
// The two lists on a desk, in the solve page's frame: named rows, a heading for each half, the
// people at the foot of Down, and the lists out of sight at a key.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import type { Clue } from "../domain/types";
import { SolveFrame, blankShape } from "../solveLayout/SolveFrame";
import { LAYOUT_KEY, layoutStore } from "../solveLayout/layoutStore";
import { PlacePictures } from "../solveLayout/PlacePictures";
import { ClueColumns, ClueStrip } from "./Clues";
import type { AnalysisTab } from "./Clues";
import { clueRowLabel } from "./clueLines";

const across: Clue = {
  number: 18,
  direction: "across",
  cells: [0, 1, 2],
  text: "Capital of France",
};
const down: Clue = {
  number: 2,
  direction: "down",
  cells: [1, 4, 7],
  text: "Not off.",
};
const lists = {
  across: [across],
  down: [down],
  activeAcross: 18,
  activeDown: null,
  currentDirection: "across" as const,
  onJump: vi.fn(),
};

let host: HTMLElement;
let root: Root;
let size = { width: 1400, height: 830 };
let desk = true;

beforeEach(() => {
  (globalThis as Record<string, unknown>)["IS_REACT_ACT_ENVIRONMENT"] = true;
  window.localStorage.clear();
  layoutStore.forget();
  size = { width: 1400, height: 830 };
  desk = true;
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(
    () => size.width,
  );
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(
    () => size.height,
  );
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: query.includes("48rem") ? desk : false,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
  HTMLElement.prototype.scrollTo = vi.fn() as never;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

const draw = (
  props: Partial<React.ComponentProps<typeof ClueColumns>> = {},
): void =>
  act(() =>
    root.render(
      <SolveFrame shape={blankShape()} solving>
        <ClueColumns {...lists} solvingNow={<p>Mara</p>} {...props} />
      </SolveFrame>,
    ),
  );
const list = (direction: string): Element | null =>
  host.querySelector(`[data-place="${direction}"]`);
const key = (init: KeyboardEventInit, on: EventTarget = host): void =>
  act(() => {
    on.dispatchEvent(
      new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        ...init,
      }),
    );
  });

describe("the clue lists on a desk", () => {
  it("names each row with its whole spoken line, under its direction", () => {
    draw();
    for (const clue of [across, down]) {
      const at = list(clue.direction)!;
      expect(at.querySelector("h2")!.textContent).toBe(
        Copy.solve.direction.name({ direction: clue.direction }),
      );
      expect(at.querySelector("li button")!.getAttribute("aria-label")).toBe(
        clueRowLabel(clue),
      );
    }
  });
  it("says a direction with no clues has none", () => {
    draw({ across: [], down: [] });
    expect(host.textContent!.split(Copy.solve.clueList.empty)).toHaveLength(3);
  });
  it("has the people at the foot of Down", () => {
    draw();
    expect(list("down")!.lastElementChild!.textContent).toBe("Mara");
    expect(list("across")!.textContent).not.toContain("Mara");
  });
  it("draws neither on a phone, whose clues are the bar and the sheet", () => {
    desk = false;
    draw();
    expect(list("across")).toBeNull();
    expect(host.querySelector(".solve-frame")!.getAttribute("style")).toBe(
      null,
    );
  });
});

describe("the clues out of sight", () => {
  it("\\ hides both lists, moves nothing else, and brings them back", () => {
    draw();
    const frame = host.querySelector(".solve-frame")!;
    const before = frame.getAttribute("style");
    key({ key: "\\" });
    expect(list("across")).toBeNull();
    expect(list("down")).toBeNull();
    expect(frame.getAttribute("style")).toBe(before);
    expect(JSON.parse(localStorage.getItem(LAYOUT_KEY)!).wide.hidden).toBe(
      true,
    );
    key({ key: "\\" });
    expect(list("across")).not.toBeNull();
  });
  it("leaves the key alone in a field, and with a modifier held", () => {
    draw();
    const field = document.createElement("input");
    host.append(field);
    key({ key: "\\" }, field);
    key({ key: "\\", metaKey: true });
    expect(list("across")).not.toBeNull();
    field.remove();
  });
});

describe("a completed room without the endgame", () => {
  const tab = (value: AnalysisTab["value"]): AnalysisTab => ({
    value,
    onChange: () => {},
    content: <p>The analysis</p>,
  });
  it("has the analysis in the story's place, and keeps the list on the other side", () => {
    draw({ analysisTab: tab("analysis") });
    expect(list("story")!.textContent).toContain("The analysis");
    expect(list("down")).toBeNull();
    expect(list("across")).not.toBeNull();
  });
  it("has the clues back under the same tabs", () => {
    draw({ analysisTab: tab("clues") });
    expect(list("story")!.querySelectorAll("[role=tab]")).toHaveLength(2);
    expect(list("story")!.textContent).not.toContain("The analysis");
    expect(list("down")).not.toBeNull();
  });
});

describe("over the on-screen keys (design/solve/FRAME.md W8)", () => {
  const onOpen = vi.fn();
  const over = (keys: "standing" | "gone" | undefined): void =>
    act(() =>
      root.render(
        <SolveFrame shape={blankShape()} solving keys={keys}>
          <ClueStrip clue={across} onOpen={onOpen} />
          <ClueColumns {...lists} />
          <PlacePictures />
        </SolveFrame>,
      ),
    );
  const opener = () =>
    host.querySelector<HTMLButtonElement>("[data-part=clue-sheet]");
  const choices = () =>
    [...host.querySelectorAll("[role=radio]")].map((el) => el.textContent);
  const name = (place: string) => Copy.solve.layout.place({ place });
  const boardOf = () => {
    const { style } = host.querySelector<HTMLElement>(".solve-frame")!;
    return ["x", "y", "w", "h"].map((side) =>
      style.getPropertyValue(`--board-${side}`),
    );
  };
  beforeEach(() => {
    onOpen.mockClear();
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(
      function (this: HTMLElement) {
        return this.classList.contains("keys-room") ? 151 : 20;
      },
    );
  });

  it("held up, the lists are behind one button in the band, and stand again once the keys are away", () => {
    size = { width: 786, height: 958 };
    over("standing");
    expect(list("across")).toBeNull();
    expect(opener()!.getAttribute("aria-label")).toBe(Copy.solve.clueList.show);
    act(() => opener()!.click());
    expect(onOpen).toHaveBeenCalledOnce();
    expect(choices()).toEqual(["auto", "right", "left"].map(name));

    size = { width: 786, height: 1109 };
    over(undefined);
    expect(list("across")).not.toBeNull();
    expect(opener()).toBeNull();
    expect(choices()).toHaveLength(6);
  });
  it("sideways, the lists stand, and there are the sides to choose", () => {
    size = { width: 1146, height: 598 };
    over("standing");
    expect(list("across")).not.toBeNull();
    expect(opener()).toBeNull();
    expect(choices()).toEqual(["auto", "right", "left", "hidden"].map(name));
  });
  it("the board stays where it was when the keys go at a finish and the frame has their room", () => {
    size = { width: 1146, height: 598 };
    over("standing");
    const board = boardOf();
    size = { width: 1146, height: 749 };
    over("gone");
    expect(boardOf()).toEqual(board);
    over(undefined);
    expect(boardOf()).not.toEqual(board);
  });
});
