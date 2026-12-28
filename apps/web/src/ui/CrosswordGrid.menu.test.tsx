// A square held by a finger, or right clicked, asks for its menu (design/solve/ASKING.md A1, A2, A5): once,
// with the browser's own menu held back and the click of the finger's lift swallowed. A press that moves
// or lifts sooner is a tap or a pan, a mouse button held down is nothing, and a board with no menu leaves
// the browser's alone.
// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CrosswordGrid } from "./CrosswordGrid";
import { HOLD_MS } from "../grid/gestures";
import type { Puzzle } from "../domain/types";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const puzzle: Puzzle = {
  cols: 3,
  rows: 1,
  blocks: new Set([2]),
  numbers: new Map([[0, 1]]),
  circles: new Set(),
  wrong: new Set(),
  acrossClues: [],
  downClues: [],
};

let host: HTMLDivElement;
let root: Root;
const onCellClick = vi.fn();
const onCellMenu = vi.fn();

const draw = (menu: boolean) =>
  act(() =>
    root.render(
      <CrosswordGrid
        puzzle={puzzle}
        fills={new Map()}
        selection={{ cell: 0, direction: "across" }}
        presence={new Map()}
        flashes={new Map()}
        onCellClick={onCellClick}
        onCellMenu={menu ? onCellMenu : undefined}
        onFlashEnd={() => {}}
      />,
    ),
  );
beforeEach(() => {
  vi.useFakeTimers();
  onCellClick.mockReset();
  onCellMenu.mockReset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  draw(true);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

const square = () => host.querySelector('rect[data-square="1"]')!;
const pointer = (type: string, over: PointerEventInit = {}) =>
  act(() => {
    square().dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        pointerType: "touch",
        isPrimary: true,
        button: 0,
        ...over,
      }),
    );
  });
const click = () =>
  act(() => {
    square().dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
/** Whether the browser's own menu was held back. */
const contextMenu = (over: PointerEventInit = {}): boolean => {
  const event = new PointerEvent("contextmenu", {
    bubbles: true,
    cancelable: true,
    ...over,
  });
  act(() => {
    square().dispatchEvent(event);
  });
  return event.defaultPrevented;
};
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe("A1 a held square", () => {
  it("A1: a finger that rests asks once, and the click its lift makes does nothing more", () => {
    pointer("pointerdown");
    wait(HOLD_MS + 10);
    expect(onCellMenu).toHaveBeenCalledTimes(1);
    expect(onCellMenu).toHaveBeenCalledWith(1, "touch", expect.anything());
    pointer("pointerup");
    click();
    expect(onCellClick).not.toHaveBeenCalled();
  });

  it("A1: a phone whose own long press comes too, before ours or after, still asks once", () => {
    pointer("pointerdown");
    wait(HOLD_MS - 50);
    expect(contextMenu({ pointerType: "touch" })).toBe(true);
    wait(HOLD_MS);
    expect(onCellMenu).toHaveBeenCalledTimes(1);

    onCellMenu.mockReset();
    pointer("pointerup");
    pointer("pointerdown");
    wait(HOLD_MS + 50);
    expect(contextMenu({ pointerType: "touch" })).toBe(true);
    expect(onCellMenu).toHaveBeenCalledTimes(1);
  });

  it("A2: an early lift is a tap, and a finger that moves is a pan", () => {
    pointer("pointerdown");
    wait(HOLD_MS / 2);
    pointer("pointerup");
    click();
    wait(HOLD_MS);
    expect(onCellClick).toHaveBeenCalledWith(1);

    pointer("pointerdown", { clientX: 10, clientY: 10 });
    pointer("pointermove", { clientX: 30, clientY: 10 });
    wait(HOLD_MS * 2);
    expect(onCellMenu).not.toHaveBeenCalled();
  });

  it("A2: a second finger is a pinch, and never a hold", () => {
    pointer("pointerdown");
    pointer("pointerdown", { isPrimary: false, pointerId: 2 });
    wait(HOLD_MS * 2);
    expect(onCellMenu).not.toHaveBeenCalled();
  });

  it("A1: a mouse button held down is nothing", () => {
    pointer("pointerdown", { pointerType: "mouse" });
    wait(HOLD_MS * 2);
    expect(onCellMenu).not.toHaveBeenCalled();
  });
});

describe("A5 a right click", () => {
  it("A5: asks where the pointer is, in place of the browser's menu", () => {
    expect(
      contextMenu({ pointerType: "mouse", clientX: 40, clientY: 20 }),
    ).toBe(true);
    const [cell, by, at] = onCellMenu.mock.calls[0]!;
    expect([cell, by, at.x, at.y, at.width]).toEqual([1, "pointer", 40, 20, 0]);
  });

  it("A5: Safari and Firefox do not say what pressed, and the press before does", () => {
    pointer("pointerdown", { pointerType: "mouse", button: 2 });
    contextMenu({ pointerType: "" });
    expect(onCellMenu).toHaveBeenCalledWith(1, "pointer", expect.anything());
  });

  it("A4: a board with no menu leaves the browser's alone, and holds nothing", () => {
    draw(false);
    expect(contextMenu({ pointerType: "mouse" })).toBe(false);
    pointer("pointerdown");
    wait(HOLD_MS * 2);
    click();
    expect(onCellClick).toHaveBeenCalledWith(1);
    expect(host.querySelector('rect[data-square="2"]')).toBeNull();
  });
});
