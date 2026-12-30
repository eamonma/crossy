// @vitest-environment happy-dom
// The Studio's board on a page: what it draws from an open puzzle, that a change redraws only its own
// layer, and that a mouse, the keyboard, a menu and the clipboard reach the puzzle. What each tool
// and key means is input.test.ts's.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSource } from "../../grid/source";
import { fakeServices } from "../contracts/fakes";
import type { StudioStore } from "../contracts";
import { NO_MARKS } from "@crossy/studio-desk";
import type { BoardMarks } from "../contracts";
import { looks, openPuzzle } from "@crossy/studio-desk/testing";
import { StudioBoard } from "./StudioBoard";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let page: HTMLDivElement;
beforeEach(() => {
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
  // The grid is drawn 40 by 30 at the page's corner: ten pixels a square.
  vi.spyOn(SVGSVGElement.prototype, "getBoundingClientRect").mockReturnValue({
    left: 0,
    top: 0,
    width: 40,
    height: 30,
  } as DOMRect);
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
  vi.restoreAllMocks();
});

const ROWS = ["CAT.", ".#..", "...."];
const services = fakeServices();
function mount(
  studio: StudioStore,
  over: Partial<Parameters<typeof StudioBoard>[0]> = {},
) {
  act(() =>
    root.render(
      <StudioBoard
        studio={studio}
        services={services}
        form="desktop"
        {...over}
      />,
    ),
  );
  return studio;
}
const grid = () => page.querySelector<HTMLElement>('[role="grid"]')!;
const svg = () => page.querySelector("svg.board")!;
const pointer = (type: string, square: number, init: PointerEventInit = {}) =>
  act(
    () =>
      void svg().dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          pointerType: "mouse",
          clientX: (square % 4) * 10 + 5,
          clientY: Math.floor(square / 4) * 10 + 5,
          ...init,
        }),
      ),
  );
const click = (square: number, init?: PointerEventInit) => {
  pointer("pointerdown", square, init);
  pointer("pointerup", square, init);
};
const key = (name: string, init: KeyboardEventInit = {}) => {
  const e = new KeyboardEvent("keydown", {
    key: name,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  act(() => void grid().dispatchEvent(e));
  return e;
};
/** The name a screen reader has for the cursor's square. */
const spoken = () =>
  document
    .getElementById(grid().getAttribute("aria-activedescendant")!)!
    .getAttribute("aria-label");
const live = () => page.querySelector('[aria-live="polite"]')!.textContent;

describe("StudioBoard: typing and clicking", () => {
  it("INV-6: nothing under the grid can reach a recording", () => {
    mount(openPuzzle(ROWS));
    expect(svg().closest(".ph-no-capture")).not.toBeNull();
    expect(page.querySelector(".ph-no-capture")!.contains(grid())).toBe(true);
  });

  it("says how to leave it, since Tab moves between entries", () => {
    mount(openPuzzle(ROWS));
    expect(grid().getAttribute("aria-label")).toBe("4 by 3 grid");
    expect(grid().getAttribute("aria-description")).toBe(
      "Press F6 to leave the grid.",
    );
    expect(key("Tab").defaultPrevented).toBe(true);
    expect(key("F6").defaultPrevented).toBe(false);
  });

  it("a click moves the cursor and a letter goes in", () => {
    const studio = mount(openPuzzle(ROWS));
    click(3);
    expect(key("s").defaultPrevented).toBe(true);
    expect(looks(studio)[0]).toBe("CATS");
    expect(spoken()).toContain("S");
  });

  it("a key that is not the grid's is left to the page, and a modified one passes on", () => {
    mount(openPuzzle(ROWS));
    const heard: string[] = [];
    const hear = (e: KeyboardEvent) => heard.push(e.key);
    document.addEventListener("keydown", hear);
    for (const [name, init] of [
      ["F6", {}],
      ["Enter", { metaKey: true }],
      ["k", { metaKey: true }],
    ] as const)
      expect(key(name, init).defaultPrevented, name).toBe(false);
    // The grid's own keys do not also reach a shortcut the page has for them.
    key("z", { metaKey: true });
    key("a");
    document.removeEventListener("keydown", hear);
    expect(heard).toEqual(["F6", "Enter", "k"]);
  });

  it("the black squares tool shows where one and its partners would go, then puts them there", () => {
    const studio = mount(
      openPuzzle(
        ["....", "....", "...."],
        { tool: "blackSquares" },
        { symmetry: "rotational" },
      ),
    );
    const ghost = () => page.querySelector("[data-preview]");
    expect(ghost()).toBeNull();
    pointer("pointermove", 1);
    expect(ghost()!.querySelector("path")!.getAttribute("d")).toBe(
      "M36 0h36v36h-36ZM72 72h36v36h-36Z",
    );
    click(1);
    expect(looks(studio)).toEqual([".#..", "....", "..#."]);
  });
});

describe("StudioBoard: a change redraws its own layer and nothing else", () => {
  /** The svg nodes that change while `change` runs. */
  async function touched(change: () => void): Promise<Set<string>> {
    const nodes = new Set<string>();
    const observer = new MutationObserver((records) => {
      for (const { target } of records) {
        const el =
          target.nodeType === 1 ? (target as Element) : target.parentElement!;
        nodes.add(
          el.closest("[data-layer]")?.getAttribute("data-layer") ?? "?",
        );
      }
    });
    observer.observe(svg(), {
      attributes: true,
      characterData: true,
      childList: true,
      subtree: true,
    });
    act(change);
    await Promise.resolve();
    observer.disconnect();
    return nodes;
  }

  it("a letter touches the letters, a cursor move the cursor", async () => {
    const studio = mount(openPuzzle(ROWS));
    expect(
      await touched(() =>
        studio.run({ type: "fill", squares: [3], values: ["S"] }),
      ),
    ).toEqual(new Set(["letters"]));
    expect(await touched(() => studio.session.set({ cursor: 2 }))).toEqual(
      new Set(["cursor"]),
    );
  });

  it("autofill at work writes its letters without a render", async () => {
    const searching = createSource<ReadonlyMap<number, string>>(new Map());
    mount(openPuzzle(ROWS), { searching });
    expect(await touched(() => searching.set(new Map([[3, "X"]])))).toEqual(
      new Set(["searching"]),
    );
    expect(svg().textContent).toContain("X");
  });
});

describe("StudioBoard: marks", () => {
  it("draws and says what the rest of the Studio found out", () => {
    const marks = createSource<BoardMarks>({
      ...NO_MARKS,
      errors: new Set([3]),
    });
    mount(openPuzzle(ROWS, { cursor: 3 }), { marks });
    expect(spoken()).toBe("3, blank, error");
    act(() => marks.set({ ...NO_MARKS, counts: new Map([[3, 4]]) }));
    expect(spoken()).toBe("3, blank, 4 letters fit");
  });

  it("a word being tried shows over the empty squares alone", () => {
    const studio = mount(openPuzzle(ROWS, { cursor: 3 }));
    act(() =>
      studio.session.set({
        trying: { squares: [0, 1, 2, 3], values: ["C", "A", "T", "S"] },
      }),
    );
    expect(page.querySelector('[data-layer="trying"]')!.textContent).toBe("S");
    expect(spoken()).toBe("3, blank, trying S");
  });
});

describe("StudioBoard: what a screen reader hears as things change", () => {
  it("entering an entry says it once, and typing in it does not repeat it", () => {
    mount(openPuzzle(["CAT.", "....", "...."], { cursor: 1 }));
    expect(live()).toBe("1 Across, 4 letters, C A T ?");
    key("End");
    key("x");
    expect(live()).toBe("1 Across, 4 letters, C A T ?");
    key("ArrowDown");
    expect(live()).toMatch(/^4 Down, 3 letters/);
  });

  it("a selected area says its size, and its squares are selected", () => {
    mount(openPuzzle(ROWS));
    key("ArrowRight", { shiftKey: true });
    expect(live()).toBe("2 squares selected");
    expect(page.querySelectorAll('[aria-selected="true"]')).toHaveLength(2);
  });
});

describe("StudioBoard: the menu", () => {
  it("a right click asks for it where the pointer is", () => {
    const onMenu = vi.fn();
    mount(openPuzzle(ROWS), { onMenu });
    pointer("contextmenu", 6, { button: 2 });
    expect(onMenu).toHaveBeenCalledWith({ squares: [6], x: 25, y: 15 });
  });

  it("Shift+F10 asks for it at the cursor's square", () => {
    const onMenu = vi.fn();
    mount(openPuzzle(ROWS, { cursor: 6 }), { onMenu });
    key("F10", { shiftKey: true });
    expect(onMenu).toHaveBeenCalledWith({
      squares: [6],
      x: 25,
      y: 15,
      byKey: true,
    });
  });
});

describe("StudioBoard: a command being pointed at", () => {
  it("fades the letters it would take out, and nothing else is drawn again", () => {
    const losing = createSource<ReadonlySet<number>>(new Set());
    mount(openPuzzle(ROWS), { losing });
    const faded = () => page.querySelector('[data-layer="losing"]');
    expect(faded()?.childElementCount ?? 0).toBe(0);
    act(() => losing.set(new Set([0, 1])));
    expect(faded()?.childElementCount).toBe(1);
  });
});

describe("StudioBoard: the clipboard", () => {
  const clip = (type: "copy" | "cut" | "paste", text = "") => {
    const data = new Map([["text/plain", text]]);
    const e = new Event(type, { bubbles: true, cancelable: true });
    Object.assign(e, {
      clipboardData: {
        getData: (kind: string) => data.get(kind) ?? "",
        setData: (kind: string, value: string) => data.set(kind, value),
      },
    });
    act(() => void grid().dispatchEvent(e));
    return data.get("text/plain");
  };

  it("copies the entry, or the selected area", () => {
    const studio = mount(openPuzzle(ROWS));
    expect(clip("copy")).toBe("CAT?");
    act(() =>
      studio.session.set({ area: { anchor: 0, focus: 1, squares: [0, 1] } }),
    );
    expect(clip("copy")).toBe("CA");
    expect(looks(studio)).toEqual(ROWS);
  });

  it("cuts an area, and pastes a word as one step", () => {
    const studio = mount(openPuzzle(ROWS));
    act(() =>
      studio.session.set({ area: { anchor: 0, focus: 2, squares: [0, 1, 2] } }),
    );
    expect(clip("cut")).toBe("CAT");
    expect(looks(studio)[0]).toBe("....");
    clip("paste", "dog s");
    expect(looks(studio)[0]).toBe("DOGS");
    act(() => studio.undo());
    expect(looks(studio)[0]).toBe("....");
  });

  it("a puzzle open for reading only can be copied and not changed", () => {
    const studio = mount(openPuzzle(ROWS, {}, { editable: false }));
    expect(grid().getAttribute("aria-readonly")).toBe("true");
    clip("paste", "DOGS");
    expect(clip("copy")).toBe("CAT?");
    expect(looks(studio)).toEqual(ROWS);
  });
});

describe("StudioBoard: a rebus", () => {
  it("shows its letters in the square as they are typed, beside the entry box", () => {
    const studio = mount(openPuzzle(ROWS, { cursor: 3 }));
    key("Escape");
    expect(page.querySelector(".rebus-lens")).not.toBeNull();
    key("o");
    key("n");
    expect(page.querySelector('[data-layer="letters"]')!.textContent).toContain(
      "ON",
    );
    expect(looks(studio)[0]).toBe("CAT.");
    key("Enter");
    expect(page.querySelector(".rebus-lens")).toBeNull();
    expect(studio.read().view.slices.letters.get(3)).toBe("ON");
  });
});
