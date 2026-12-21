// Press and hold a square (design/solve/REBUS.md R2): a hold of about half a second opens a rebus
// entry there, and the click its lift makes does nothing more; a move or an early lift is a plain
// tap.
// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CrosswordGrid, HOLD_MS } from "./CrosswordGrid";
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
const onCellHold = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  onCellClick.mockReset();
  onCellHold.mockReset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root.render(
      <CrosswordGrid
        puzzle={puzzle}
        fills={new Map()}
        selection={{ cell: 0, direction: "across" }}
        presence={new Map()}
        flashes={new Map()}
        onCellClick={onCellClick}
        onCellHold={onCellHold}
        onFlashEnd={() => {}}
      />,
    ),
  );
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

const square = (cell: number) =>
  host.querySelectorAll("rect")[cell * 1] as SVGRectElement;

const pointer = (el: Element, type: string, x = 0, y = 0) =>
  act(() => {
    el.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        pointerType: "touch",
        isPrimary: true,
        button: 0,
        clientX: x,
        clientY: y,
      }),
    );
  });

describe("R2 a hold on a square opens a rebus entry there", () => {
  it("a hold past the threshold fires once, and swallows the click its lift makes", () => {
    const rect = host.querySelector('rect[data-square="1"]')!;
    pointer(rect, "pointerdown");
    act(() => vi.advanceTimersByTime(HOLD_MS + 10));
    expect(onCellHold).toHaveBeenCalledWith(1);
    pointer(rect, "pointerup");
    act(() =>
      (rect as unknown as HTMLElement).dispatchEvent(
        new MouseEvent("click", { bubbles: true }),
      ),
    );
    expect(onCellClick).not.toHaveBeenCalled();
  });

  it("an early lift is a plain tap", () => {
    const rect = host.querySelector('rect[data-square="1"]')!;
    pointer(rect, "pointerdown");
    act(() => vi.advanceTimersByTime(HOLD_MS / 2));
    pointer(rect, "pointerup");
    act(() =>
      (rect as unknown as HTMLElement).dispatchEvent(
        new MouseEvent("click", { bubbles: true }),
      ),
    );
    act(() => vi.advanceTimersByTime(HOLD_MS));
    expect(onCellHold).not.toHaveBeenCalled();
    expect(onCellClick).toHaveBeenCalledWith(1);
  });

  it("a finger that moves (a pan or a swipe) never opens one", () => {
    const rect = host.querySelector('rect[data-square="1"]')!;
    pointer(rect, "pointerdown", 10, 10);
    pointer(rect, "pointermove", 30, 10);
    act(() => vi.advanceTimersByTime(HOLD_MS * 2));
    expect(onCellHold).not.toHaveBeenCalled();
  });

  it("a black square takes no hold", () => {
    expect(host.querySelector('rect[data-square="2"]')).toBeNull();
    void square;
  });
});
