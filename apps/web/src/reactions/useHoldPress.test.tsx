// @vitest-environment happy-dom
// The finish spam on a reaction button (PROTOCOL.md §9): on a completed board a tap sends one
// sticker and a hold streams the ramp on the square the first frame landed on, until a release
// anywhere; a keyboard activation sends one; before completion the button is a plain click.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReactionTray } from "./ReactionTray";
import { DEFAULT_RESOLVED_REACTION_SET } from "./reactionSet";
import { HOLD_FRAME_MS } from "./spam";
import type { ReactionHold } from "./useHoldPress";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

function tray(hold: ReactionHold | undefined, taps: string[]) {
  act(() =>
    root.render(
      <ReactionTray
        options={DEFAULT_RESOLVED_REACTION_SET.options}
        onReact={(emoji) => taps.push(emoji)}
        hold={hold}
      />,
    ),
  );
  return host.querySelector<HTMLButtonElement>("button")!;
}

function recording() {
  const frames: [string, number, number][] = [];
  const hold: ReactionHold = {
    first: (emoji) => {
      frames.push([emoji, 7, 1]);
      return 7;
    },
    again: (emoji, cell, count) => {
      frames.push([emoji, cell, count]);
      return true;
    },
  };
  return { frames, hold };
}

const press = (el: Element) =>
  act(() => {
    el.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, button: 0 }),
    );
  });
const release = () =>
  act(() => {
    window.dispatchEvent(new PointerEvent("pointerup"));
  });
const click = (el: Element, detail: number) =>
  act(() => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, detail }));
  });

describe("a reaction button on a completed board (the finish spam)", () => {
  it("a tap is one sticker: the press sends it and the click after it sends nothing", () => {
    const { frames, hold } = recording();
    const taps: string[] = [];
    const button = tray(hold, taps);
    press(button);
    release();
    click(button, 1);
    act(() => vi.advanceTimersByTime(HOLD_FRAME_MS * 4));
    expect(frames).toEqual([["🔥", 7, 1]]);
    expect(taps).toEqual([]);
  });

  it("a hold streams the ramp on the first frame's square until it is let go anywhere", () => {
    const { frames, hold } = recording();
    const button = tray(hold, []);
    press(button);
    act(() => vi.advanceTimersByTime(HOLD_FRAME_MS * 5));
    release();
    act(() => vi.advanceTimersByTime(HOLD_FRAME_MS * 5));
    expect(frames.map(([, cell, count]) => [cell, count])).toEqual([
      [7, 1],
      [7, 2],
      [7, 2],
      [7, 3],
      [7, 5],
      [7, 8],
    ]);
  });

  it("a keyboard activation is one sticker", () => {
    const { frames, hold } = recording();
    const taps: string[] = [];
    click(tray(hold, taps), 0);
    expect(taps).toEqual(["🔥"]);
    expect(frames).toEqual([]);
  });

  it("before completion a press streams nothing and the click is the reaction, as always", () => {
    const taps: string[] = [];
    const button = tray(undefined, taps);
    press(button);
    act(() => vi.advanceTimersByTime(HOLD_FRAME_MS * 5));
    click(button, 1);
    expect(taps).toEqual(["🔥"]);
    expect(button.title).toBe("");
  });
});
