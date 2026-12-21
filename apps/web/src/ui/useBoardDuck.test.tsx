// @vitest-environment happy-dom
// The board's duck as the view keeps it (design/solve/FLARE.md F9, F17): a request runs down, held
// and up on the clock and ends by itself; a newer one replaces it; under reduced motion there is
// no duck at all.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBoardDuck } from "./useBoardDuck";
import type { BoardDuckControl } from "./useBoardDuck";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let duck: BoardDuckControl;

function Harness({ reduced }: { reduced: boolean }) {
  duck = useBoardDuck(reduced);
  return null;
}

beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement("div");
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe("F9 the duck as a state of the board", () => {
  it("F9: a request goes down, holds, comes back up, then ends by itself", () => {
    act(() => root.render(<Harness reduced={false} />));
    expect(duck.phase).toBeNull();
    act(() => duck.request({ keep: new Set([1, 2]) }));
    expect(duck.phase).toBe("down");
    expect([...(duck.keep ?? [])]).toEqual([1, 2]);
    wait(150);
    expect(duck.phase).toBe("held");
    wait(600);
    expect(duck.phase).toBe("up");
    wait(250);
    expect(duck.phase).toBeNull();
  });

  it("F9: a newer request replaces the one running", () => {
    act(() => root.render(<Harness reduced={false} />));
    act(() => duck.request({ keep: new Set([1]) }));
    wait(700);
    act(() => duck.request({ keep: new Set([5]) }));
    expect(duck.phase).toBe("down");
    expect([...(duck.keep ?? [])]).toEqual([5]);
    wait(150);
    wait(600);
    expect(duck.phase).toBe("up");
  });
});

describe("F17 reduced motion", () => {
  it("F17: no duck and no dip", () => {
    act(() => root.render(<Harness reduced={true} />));
    act(() => duck.request({ keep: new Set([1]) }));
    expect(duck.phase).toBeNull();
  });
});
