// @vitest-environment happy-dom
// The call button and the call key (design/solve/FLARE.md F1, F2, F3, F4, F5, F6), driven through
// the DOM with a fake clock: a tap sends nothing, a hold sends exactly one flare at the cursor's
// word, an early release sends none, an assistive activation sends at once, the rest holds the
// next one back, and the key on a computer does the same.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import type { Direction } from "@crossy/engine";
import { CallButton } from "./CallButton";
import { CALL_KEY, useCall } from "./useCall";
import type { CallSource } from "./useCall";
import { fixturePuzzle } from "./fixture";
import { FLARE_REST_MS } from "./hold";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const puzzle = fixturePuzzle();
let host: HTMLDivElement;
let root: Root;
let sent: { cell: number; direction: Direction }[];
let hints: CallSource[];
let confirmed: string[];
let call: ReturnType<typeof useCall> | null;

beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  sent = [];
  hints = [];
  confirmed = [];
  call = null;
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

function Harness({
  enabled,
  cell,
  direction,
}: {
  enabled: boolean;
  cell: number;
  direction: Direction;
}) {
  const c = useCall({
    store: { flare: (cell, direction) => sent.push({ cell, direction }) },
    puzzle,
    cursor: { cell, direction },
    enabled,
    onHint: (source) => hints.push(source),
    onSent: (clue) => confirmed.push(`${clue.number}${clue.direction}`),
  });
  call = c;
  return (
    <CallButton
      call={c}
      face={{ initial: "M", color: "#6F66D4" }}
      isDark={false}
      keyName="Enter"
    />
  );
}

function mount(enabled = true, cell = 8, direction: Direction = "across") {
  act(() =>
    root.render(
      <Harness enabled={enabled} cell={cell} direction={direction} />,
    ),
  );
  return host.querySelector<HTMLButtonElement>("button");
}

const down = (el: Element) =>
  act(() => {
    el.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, button: 0 }),
    );
  });
const up = () =>
  act(() => {
    window.dispatchEvent(new PointerEvent("pointerup"));
  });
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const click = (el: Element, detail: number) =>
  act(() => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, detail }));
  });

describe("F1 the button", () => {
  it("F1: its face is the sender's initial, and its spoken label is room.flare.button", () => {
    const button = mount()!;
    expect(button.getAttribute("aria-label")).toBe(Copy.room.flare.button);
    expect(button.textContent).toContain("M");
  });

  it("F6: on a computer its tooltip names the key", () => {
    const button = mount()!;
    expect(button.title).toBe(Copy.room.flare.keyHint({ key: "Enter" }));
  });
});

describe("F3 hold to send", () => {
  it("F3: a plain tap sends nothing and shows the hold hint", () => {
    const button = mount()!;
    down(button);
    wait(80);
    up();
    click(button, 1);
    wait(1000);
    expect(sent).toEqual([]);
    expect(hints).toEqual(["button"]);
  });

  it("F3, F4: a hold of 500 ms sends exactly one flare, at the cursor's square and word", () => {
    const button = mount(true, 8, "down")!;
    down(button);
    wait(499);
    expect(sent).toEqual([]);
    wait(1);
    expect(sent).toEqual([{ cell: 8, direction: "down" }]);
    wait(600);
    up();
    click(button, 1);
    expect(sent).toHaveLength(1);
    expect(hints).toEqual([]);
    expect(confirmed).toEqual(["2down"]);
  });

  it("F4: from a square with no word the cursor's way, it sends the other direction", () => {
    const button = mount(true, 5, "across")!;
    down(button);
    wait(500);
    expect(sent).toEqual([{ cell: 5, direction: "down" }]);
  });

  it("F3: an early release sends nothing", () => {
    const button = mount()!;
    down(button);
    wait(450);
    up();
    wait(1000);
    expect(sent).toEqual([]);
  });

  it("F3: an assistive or keyboard activation sends at once", () => {
    const button = mount()!;
    click(button, 0);
    expect(sent).toEqual([{ cell: 8, direction: "across" }]);
  });

  it("F2: the button leaving mid-hold sends nothing", () => {
    const button = mount()!;
    down(button);
    wait(300);
    mount(false);
    wait(400);
    expect(sent).toEqual([]);
  });
});

describe("F5 the rest", () => {
  it("F5: no second send while resting, and the rest is spoken", () => {
    const button = mount()!;
    click(button, 0);
    down(button);
    wait(600);
    up();
    click(button, 0);
    expect(sent).toHaveLength(1);
    expect(button.getAttribute("aria-description")).toBe(
      Copy.room.flare.resting,
    );
    expect(button.dataset["state"]).toBe("resting");
  });

  it("F5: after about 8 seconds it sends again", () => {
    const button = mount()!;
    click(button, 0);
    wait(FLARE_REST_MS);
    expect(button.dataset["state"]).toBe("idle");
    click(button, 0);
    expect(sent).toHaveLength(2);
  });
});

describe("F6 the key on a computer", () => {
  it("F6: the key is Enter, outside the letters, digits and reaction keys", () => {
    expect(CALL_KEY).toBe("Enter");
  });

  it("F6: holding it 500 ms sends once; its repeats are taken and send nothing more", () => {
    mount();
    let taken = false;
    act(() => {
      taken = call!.keyDown("Enter", false);
    });
    expect(taken).toBe(true);
    wait(300);
    act(() => {
      expect(call!.keyDown("Enter", true)).toBe(true);
    });
    wait(200);
    expect(sent).toEqual([{ cell: 8, direction: "across" }]);
    act(() => {
      call!.keyUp("Enter");
    });
    expect(sent).toHaveLength(1);
  });

  it("F6: a short press sends nothing and hints at the key", () => {
    mount();
    act(() => void call!.keyDown("Enter", false));
    wait(100);
    act(() => void call!.keyUp("Enter"));
    wait(600);
    expect(sent).toEqual([]);
    expect(hints).toEqual(["key"]);
  });

  it("F13: every other key falls through untouched", () => {
    mount();
    for (const key of ["a", "Z", "1", " ", "/", "?", "!", "Tab", "Backspace"])
      act(() => {
        expect(call!.keyDown(key, false)).toBe(false);
      });
    wait(1000);
    expect(sent).toEqual([]);
  });

  it("F2: with no call to make, the key is not taken", () => {
    mount(false);
    act(() => {
      expect(call!.keyDown("Enter", false)).toBe(false);
    });
  });
});
