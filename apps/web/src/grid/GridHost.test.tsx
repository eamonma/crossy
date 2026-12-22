// @vitest-environment happy-dom
// The host's own part: which listeners it adds, how events become gestures, and what it tells its
// layers. The rules of a gesture are gestures.test.ts's.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GridHost, useGrid } from "./GridHost";
import type { Tool } from "./GridHost";
import { useSource } from "./source";
import { HOLD_MS } from "./gestures";
import type { Gesture, Wants } from "./gestures";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const shape = { cols: 6, rows: 5 };
const NOTHING: Wants = {
  tap: false,
  hold: false,
  drag: false,
  menu: false,
  hover: false,
};
const ALL: Wants = {
  tap: true,
  hold: "touch",
  drag: true,
  menu: true,
  hover: true,
};
const tool = (wants: Wants): Tool<Gesture> => ({ wants, on: (g) => [g] });

let root: Root;
let place: HTMLDivElement;
let heard: string[];
const hear = (g: Gesture) => {
  const at = "hit" in g ? g.hit?.square : "to" in g ? g.to.square : undefined;
  heard.push(at === undefined ? g.type : `${g.type} ${at}`);
};
const svg = () => place.querySelector("svg")!;
/** The middle of a square, with the grid drawn at 10 pixels a square. */
const over = (square: number) => ({
  clientX: (square % 6) * 10 + 5,
  clientY: Math.floor(square / 6) * 10 + 5,
});
const fire = (type: string, square: number, init: PointerEventInit = {}) => {
  const e = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    pointerType: "mouse",
    ...over(square),
    ...init,
  });
  act(() => void svg().dispatchEvent(e));
  return e;
};

beforeEach(() => {
  vi.useFakeTimers();
  heard = [];
  place = document.createElement("div");
  document.body.append(place);
  root = createRoot(place);
  // happy-dom lays nothing out: the grid is 60 by 50 at the page's corner.
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
    left: 0,
    top: 0,
    width: 60,
    height: 50,
  } as DOMRect);
});
afterEach(() => {
  act(() => root.unmount());
  place.remove();
  vi.restoreAllMocks();
  vi.useRealTimers();
});
const mount = (t?: Tool<Gesture>, children: React.ReactNode = null) =>
  act(() =>
    root.render(
      <GridHost shape={shape} label="grid" tool={t} onIntent={hear}>
        {children}
      </GridHost>,
    ),
  );

/** The event types the host listens for, given what the board wants. */
function listensFor(t?: Tool<Gesture>): string[] {
  const add = vi.spyOn(SVGSVGElement.prototype, "addEventListener");
  mount(t);
  const types = add.mock.calls.map(([type]) => type).sort();
  add.mockRestore();
  act(() => root.render(null));
  return types;
}

describe("GridHost: a board arms only what it wants", () => {
  it("with no tool it is a picture with no listeners", () => {
    expect(listensFor()).toEqual([]);
    expect(listensFor(tool(NOTHING))).toEqual([]);
  });

  it("each want adds its own events and no others", () => {
    const press = ["pointercancel", "pointerdown", "pointermove", "pointerup"];
    const wants = (over: Partial<Wants>) =>
      listensFor(tool({ ...NOTHING, ...over }));
    expect(wants({ tap: true })).toEqual(press);
    expect(wants({ hold: "any" })).toEqual(["contextmenu", ...press]);
    expect(wants({ menu: true })).toEqual(["contextmenu"]);
    expect(wants({ hover: true })).toEqual(["pointerleave", "pointermove"]);
    // Only a board with drags may stop the page scrolling under a finger.
    expect(wants({ drag: true })).toEqual([...press, "touchmove"]);
  });
});

describe("GridHost: events in, the tool's intents out", () => {
  it("a click is a tap on the square under it", () => {
    mount(tool(ALL));
    fire("pointerdown", 13);
    fire("pointerup", 13);
    expect(heard).toEqual(["tap 13"]);
  });

  it("a mouse drag reports each square and takes the pointer", () => {
    mount(tool(ALL));
    const capture = vi.fn();
    svg().setPointerCapture = capture;
    fire("pointerdown", 0);
    fire("pointermove", 1);
    fire("pointermove", 8);
    fire("pointerup", 8);
    expect(heard).toEqual([
      "dragStart",
      "dragMove 1",
      "dragMove 8",
      "dragEnd 8",
    ]);
    expect(capture).toHaveBeenCalledWith(1);
  });

  it("a finger that rests is armed by the host's timer, and holds the page still from then", () => {
    mount(tool(ALL));
    const touch = () => {
      const e = new Event("touchmove", { bubbles: true, cancelable: true });
      svg().dispatchEvent(e);
      return e.defaultPrevented;
    };
    fire("pointerdown", 7, { pointerType: "touch" });
    expect(touch()).toBe(false);
    act(() => void vi.advanceTimersByTime(HOLD_MS));
    expect(heard).toEqual(["armed 7"]);
    expect(touch()).toBe(true);
    fire("pointerup", 7, { pointerType: "touch" });
    expect(heard).toEqual(["armed 7", "hold 7"]);
    expect(touch()).toBe(false);
  });

  it("a second finger ends the gesture", () => {
    mount(tool(ALL));
    fire("pointerdown", 7, { pointerType: "touch" });
    fire("pointerdown", 9, { pointerType: "touch", pointerId: 2 });
    act(() => void vi.advanceTimersByTime(HOLD_MS));
    fire("pointerup", 7, { pointerType: "touch" });
    expect(heard).toEqual([]);
  });

  it("a right click opens the board's menu and not the browser's", () => {
    mount(tool(ALL));
    fire("pointerdown", 4, { button: 2 });
    expect(fire("contextmenu", 4, { button: 2 }).defaultPrevented).toBe(true);
    expect(heard).toEqual(["menu 4"]);
  });

  it("a menu event that does not say its pointer is the last press's", () => {
    mount(tool(ALL));
    fire("pointerdown", 4, { pointerType: "touch" });
    const e = new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      ...over(4),
    });
    act(() => void svg().dispatchEvent(e));
    expect(e.defaultPrevented).toBe(true);
    expect(heard).toEqual([]);
  });

  it("an unmounted board leaves no timer behind", () => {
    mount(tool(ALL));
    fire("pointerdown", 7, { pointerType: "touch" });
    act(() => root.render(null));
    act(() => void vi.advanceTimersByTime(HOLD_MS));
    expect(heard).toEqual([]);
  });
});

describe("GridHost: what its layers read", () => {
  it("hover reaches a layer that subscribes and re-renders nothing else", () => {
    let renders = 0;
    function Still() {
      useGrid();
      renders += 1;
      return null;
    }
    function Hovered() {
      const square = useSource(useGrid().hover);
      return <g data-hover={square ?? "off"} />;
    }
    mount(
      tool(ALL),
      <>
        <Still />
        <Hovered />
      </>,
    );
    const before = renders;
    fire("pointermove", 9);
    expect(
      svg().querySelector("[data-hover]")!.getAttribute("data-hover"),
    ).toBe("9");
    fire("pointerleave", 9);
    expect(
      svg().querySelector("[data-hover]")!.getAttribute("data-hover"),
    ).toBe("off");
    expect(renders).toBe(before);
  });

  it("the scale is pixels a unit, measured before the first paint", () => {
    const seen: number[] = [];
    function Scale() {
      seen.push(useSource(useGrid().scale));
      return null;
    }
    mount(undefined, <Scale />);
    expect(seen.at(-1)).toBeCloseTo(60 / (6 * 36));
  });
});

describe("GridHost: the picture", () => {
  it("INV-6: letters never reach a recording, and the picture has a name", () => {
    const html = renderToStaticMarkup(
      <GridHost shape={shape} label="6 by 5 grid">
        {null}
      </GridHost>,
    );
    expect(html).toBe(
      '<svg class="board ph-no-capture" viewBox="0 0 216 180" role="img" aria-label="6 by 5 grid"></svg>',
    );
  });

  it("with no name it is hidden: the access grid speaks for it", () => {
    const html = renderToStaticMarkup(
      <GridHost shape={shape} label={null}>
        {null}
      </GridHost>,
    );
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain("role=");
  });
});
