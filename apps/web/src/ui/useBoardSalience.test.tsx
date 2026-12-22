// @vitest-environment happy-dom
// The board's salience on the clock, as a view keeps it (design/solve/SALIENCE.md Y12 to Y19): the
// wait and the legs, what stays forward on the way out, and how many times the board is drawn.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { placeOf } from "./salience";
import { useBoardSalience } from "./useBoardSalience";
import type { BoardSalience } from "./useBoardSalience";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const NONE: ReadonlySet<number> = new Set();
const ENTRY: ReadonlySet<number> = new Set([20, 21]);
const OTHER: ReadonlySet<number> = new Set([30, 31]);
const WORD = [0, 1, 2];
interface Props {
  on?: boolean;
  live?: boolean;
  cell?: number;
  linked?: ReadonlySet<number>;
  friends?: number;
  reduced?: boolean;
}

let root: Root;
let shown: BoardSalience | null;
let draws = 0;

function Harness({
  on = true,
  live = true,
  cell = 0,
  linked = ENTRY,
  friends = 1,
  reduced = false,
}: Props) {
  draws += 1;
  shown = useBoardSalience(
    { on, live, own: { cell, cells: WORD }, linked, friends, called: NONE },
    reduced,
  );
  return null;
}
const show = (props: Props = {}) =>
  act(() => root.render(<Harness {...props} />));
/** Time passes in steps, so a timer set by one draw is there for the next. */
const wait = (ms: number) => {
  for (let left = ms; left > 0; left -= 50)
    act(() => vi.advanceTimersByTime(Math.min(50, left)));
};

beforeEach(() => {
  vi.useFakeTimers();
  draws = 0;
  root = createRoot(document.createElement("div"));
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

describe("the board's salience in a view", () => {
  it("Y12 Y13: waits 300 ms, steps back over 200, and stays for as long as you are on the clue", () => {
    show();
    wait(299);
    expect(shown).toBeNull();
    wait(1);
    expect(shown?.stage).toBe("stepping");
    wait(200);
    expect(shown?.stage).toBe("back");
    wait(6_000);
    expect(shown?.stage).toBe("back");
  });

  it("Y14: leaving, the old entry stays forward through the wait, then the board comes forward", () => {
    show();
    wait(1000);
    show({ linked: NONE });
    expect(shown?.stage).toBe("back");
    expect(placeOf(shown!.forward, 20)).toBe("kept");
    wait(300);
    expect(shown?.stage).toBe("returning");
    wait(250);
    expect(shown).toBeNull();
  });

  it("Y14: from one linking clue to the next, the new entry is forward in the same draw", () => {
    show();
    wait(1000);
    show({ linked: OTHER });
    expect(shown?.stage).toBe("back");
    expect(placeOf(shown!.forward, 30)).toBe("asks");
    expect(placeOf(shown!.forward, 20)).toBe("rest");
    wait(1000);
    expect(shown?.stage).toBe("back");
  });

  it("Y19: the last friend leaving waits like any other change", () => {
    show();
    wait(1000);
    show({ friends: 0 });
    expect(shown?.stage).toBe("back");
    expect(placeOf(shown!.forward, 20)).toBe("asks");
    wait(300);
    expect(shown?.stage).toBe("returning");
  });

  it("Y4 Y5 Y15: off, alone or over, there is nothing, and turning it off is at once", () => {
    for (const props of [{ on: false }, { friends: 0 }, { live: false }]) {
      show(props);
      wait(5000);
      expect(shown).toBeNull();
    }
    show();
    wait(1000);
    expect(shown).not.toBeNull();
    show({ on: false });
    expect(shown).toBeNull();
    show();
    wait(1000);
    show({ live: false });
    expect(shown).toBeNull();
  });

  it("Y16: under reduced motion the board cuts both ways, and still waits", () => {
    show({ reduced: true });
    wait(299);
    expect(shown).toBeNull();
    wait(1);
    expect(shown?.stage).toBe("back");
    show({ reduced: true, linked: NONE });
    wait(299);
    expect(shown?.stage).toBe("back");
    wait(1);
    expect(shown).toBeNull();
  });

  it("a cursor move draws the board once, at rest and stepped back", () => {
    show({ linked: NONE });
    wait(1000);
    draws = 0;
    show({ linked: NONE, cell: 1 });
    wait(1000);
    expect(draws).toBe(1);
    show();
    wait(1000);
    draws = 0;
    show({ cell: 2 });
    show({ cell: 1, linked: OTHER });
    wait(1000);
    expect(draws).toBe(2);
  });
});
