// @vitest-environment happy-dom
// Who has to hold Check puzzle, and who does not: a mouse, a finger and a key hold, and a screen reader,
// which cannot, asks with one press. Nobody asks twice.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import { HoldButton } from "./HoldButton";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let button: HTMLButtonElement;
const asks = vi.fn();

const draw = (disabled = false): void =>
  act(() =>
    root.render(
      <HoldButton
        label={Copy.check.action}
        disabled={disabled}
        onComplete={asks}
      />,
    ),
  );
beforeEach(() => {
  vi.useFakeTimers();
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  draw();
  button = host.querySelector("button")!;
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  asks.mockReset();
  vi.useRealTimers();
});

const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const pointer = (kind: "pointerdown" | "pointerup") =>
  act(() => {
    button.dispatchEvent(
      new PointerEvent(kind, {
        bubbles: true,
        button: 0,
        pointerType: "mouse",
      }),
    );
  });
/** A click with what made it: 1 after a mouse or a finger, 0 where neither did. */
const click = (detail: 0 | 1) =>
  act(() => {
    button.dispatchEvent(new MouseEvent("click", { bubbles: true, detail }));
  });
/** A key down or up, and whether the browser may still make a click of it. */
function key(kind: "keydown" | "keyup", name: string): boolean {
  let clicks = true;
  act(() => {
    clicks = button.dispatchEvent(
      new KeyboardEvent(kind, { key: name, bubbles: true, cancelable: true }),
    );
  });
  return clicks;
}

describe("a mouse or a finger", () => {
  it("asks nothing with a short press", () => {
    pointer("pointerdown");
    wait(200);
    pointer("pointerup");
    click(1);
    wait(2_000);
    expect(asks).not.toHaveBeenCalled();
  });

  it("asks once with a hold, and not again with the click that follows", () => {
    pointer("pointerdown");
    wait(600);
    expect(asks).toHaveBeenCalledOnce();
    pointer("pointerup");
    click(1);
    wait(2_000);
    expect(asks).toHaveBeenCalledOnce();
  });
});

describe.each(["Enter", " "])("the key %j", (name) => {
  it("asks nothing with a short press, and makes no click", () => {
    expect(key("keydown", name)).toBe(false);
    wait(200);
    expect(key("keyup", name)).toBe(false);
    wait(2_000);
    expect(asks).not.toHaveBeenCalled();
  });

  it("asks once with a hold, and makes no click", () => {
    expect(key("keydown", name)).toBe(false);
    wait(600);
    expect(asks).toHaveBeenCalledOnce();
    expect(key("keyup", name)).toBe(false);
    wait(2_000);
    expect(asks).toHaveBeenCalledOnce();
  });
});

describe("a screen reader", () => {
  it("asks at once with a press, and not twice with two quick ones", () => {
    click(0);
    expect(asks).toHaveBeenCalledOnce();
    click(0);
    expect(asks).toHaveBeenCalledOnce();
  });

  it("asks nothing of a button that is off", () => {
    draw(true);
    click(0);
    expect(asks).not.toHaveBeenCalled();
  });

  it("is told what a press does, and that a key is held", () => {
    expect(button.getAttribute("aria-description")).toBe(
      Copy.check.hold.spoken,
    );
  });
});
