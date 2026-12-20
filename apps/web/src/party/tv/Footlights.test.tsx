// @vitest-environment happy-dom
// Footlights: the party screen's controls (PROTOCOL.md §12b for what a paired TV may do). The
// screen is a computer showing on a TV or a projector, run from its keyboard and mouse across a
// room. Any key or a move of the mouse raises one row of keys along the bottom edge; the lit key is
// the one you are on, and Left and Right move it. Sound says its state in its own key. Taking the
// room off asks first, in the same row, with Keep showing lit. Escape, or six quiet seconds, puts
// the row away, and the mouse's cursor hides with it. A one-line hint shows for six seconds when the
// screen starts showing a room.
import { act, useLayoutEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import { Footlights, QUIET_MS } from "./Footlights";
import type { FootlightsExit } from "./Footlights";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let toggles: number;

/** The Fullscreen API as the browser offers it: `enabled`, and what is full screen now. */
function fullscreen(enabled: boolean, current: Element | null = null) {
  const request = vi.fn(() => Promise.resolve());
  Object.defineProperty(document, "fullscreenEnabled", {
    configurable: true,
    get: () => enabled,
  });
  Object.defineProperty(document, "fullscreenElement", {
    configurable: true,
    get: () => current,
  });
  Object.defineProperty(document.documentElement, "requestFullscreen", {
    configurable: true,
    value: enabled ? request : undefined,
  });
  return request;
}

beforeEach(() => {
  vi.useFakeTimers();
  toggles = 0;
  fullscreen(false);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

function Stage({ exit }: { exit: FootlightsExit | null }) {
  const [on, setOn] = useState(true);
  return (
    <div className="tv">
      <Footlights
        sound={{
          on,
          toggle: () => {
            toggles += 1;
            setOn((v) => !v);
          },
        }}
        exit={exit}
      />
    </div>
  );
}

function mount(
  exit: FootlightsExit | null = {
    kind: "tv",
    onLeave: () => Promise.resolve(true),
  },
): void {
  act(() => root.render(<Stage exit={exit} />));
}

const row = () => host.querySelector<HTMLElement>('[role="toolbar"]')!;
const isUp = () => row().hasAttribute("data-up");
const keys = () => [...row().querySelectorAll("button")];
const lit = () => row().querySelector<HTMLButtonElement>("button[data-at]");
const keyByText = (t: string) => keys().find((b) => b.textContent === t);
const hint = () => host.querySelector<HTMLElement>("[data-part=tv-hint]")!;
const quiet = () => row().hasAttribute("data-quiet");

function key(k: string, at: EventTarget = document.activeElement ?? window) {
  const e = new KeyboardEvent("keydown", {
    key: k,
    bubbles: true,
    cancelable: true,
  });
  act(() => {
    at.dispatchEvent(e);
  });
  return e;
}
let x = 0;
/** A move of the mouse: a few readings, each somewhere new. */
function move(): void {
  for (let i = 0; i < 2; i++) {
    x += 5;
    act(() => {
      window.dispatchEvent(
        new MouseEvent("pointermove", { screenX: x, screenY: 10 }),
      );
    });
  }
}
const wait = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

describe("Footlights, the party screen's controls", () => {
  it("is one named row of real buttons, down when the screen starts showing the room", () => {
    mount();
    expect(row().getAttribute("aria-label")).toBe(Copy.party.controls.name);
    expect(isUp()).toBe(false);
    expect(row().hasAttribute("inert")).toBe(true);
    expect(keys().map((b) => b.textContent)).toEqual([
      Copy.party.sound.on,
      Copy.party.disconnect.button,
    ]);
    for (const b of keys()) expect(b.getAttribute("type")).toBe("button");
  });

  it("shows the hint for six seconds when the screen starts showing the room, and never mentions a remote's Back", async () => {
    mount();
    expect(hint().textContent).toBe(Copy.party.controls.hint);
    expect(hint().hasAttribute("data-shown")).toBe(true);
    await wait(QUIET_MS - 10);
    expect(hint().hasAttribute("data-shown")).toBe(true);
    await wait(20);
    expect(hint().hasAttribute("data-shown")).toBe(false);
    expect(host.textContent).not.toMatch(/\bBack\b/);
  });

  it("any key raises the row, lit on Sound, and that key does nothing else", () => {
    mount();
    const e = key("ArrowDown", document.body);
    expect(isUp()).toBe(true);
    expect(row().hasAttribute("inert")).toBe(false);
    expect(lit()?.textContent).toBe(Copy.party.sound.on);
    expect(document.activeElement).toBe(lit());
    expect(e.defaultPrevented).toBe(true);
    expect(toggles).toBe(0);
    // The hint goes once the row has been up.
    expect(hint().hasAttribute("data-shown")).toBe(false);
  });

  it("hears a key from the moment the row is drawn, before the page has settled", () => {
    // A key that lands between the commit that draws the screen and React's passive effects (a
    // keyboard pressed as the screen appears, on a busy machine) is the browser's next input
    // event, ahead of any queued task. Modelled here by a sibling drawn after the row that
    // presses a key in its own layout effect: the row must already be listening.
    function PressOnDraw() {
      useLayoutEffect(() => {
        document.body.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "ArrowDown",
            bubbles: true,
            cancelable: true,
          }),
        );
      }, []);
      return null;
    }
    act(() =>
      root.render(
        <div className="tv">
          <Footlights sound={{ on: true, toggle: () => {} }} exit={null} />
          <PressOnDraw />
        </div>,
      ),
    );
    expect(isUp()).toBe(true);
  });

  it("Enter raises the row and presses nothing", () => {
    mount();
    key("Enter", document.body);
    expect(isUp()).toBe(true);
    expect(toggles).toBe(0);
  });

  it("a move of the mouse raises the row too", () => {
    mount();
    move();
    expect(isUp()).toBe(true);
  });

  it("a pointer reading with no movement raises nothing, nor does the first, which only places it", () => {
    mount();
    act(() => {
      window.dispatchEvent(
        new MouseEvent("pointermove", { screenX: 1, screenY: 1 }),
      );
    });
    expect(isUp()).toBe(false);
    move();
    key("Escape");
    expect(isUp()).toBe(false);
    act(() => {
      window.dispatchEvent(
        new MouseEvent("pointermove", { screenX: x, screenY: 10 }),
      );
    });
    expect(isUp()).toBe(false);
  });

  it("Left and Right move the lit key, and focus with it; the ends hold", () => {
    mount();
    key("a", document.body);
    key("ArrowRight");
    expect(lit()?.textContent).toBe(Copy.party.disconnect.button);
    expect(document.activeElement).toBe(lit());
    key("ArrowRight");
    expect(lit()?.textContent).toBe(Copy.party.disconnect.button);
    key("ArrowLeft");
    expect(lit()?.textContent).toBe(Copy.party.sound.on);
    key("ArrowLeft");
    expect(lit()?.textContent).toBe(Copy.party.sound.on);
  });

  it("Sound says its state in its own key, and Enter toggles it", () => {
    mount();
    key("a", document.body);
    key("Enter");
    expect(toggles).toBe(1);
    expect(lit()?.textContent).toBe(Copy.party.sound.off);
    key("Enter");
    expect(toggles).toBe(2);
    expect(lit()?.textContent).toBe(Copy.party.sound.on);
  });

  it("a click presses a key directly, and lights it", () => {
    mount();
    move();
    act(() => keyByText(Copy.party.sound.on)!.click());
    expect(toggles).toBe(1);
    expect(lit()?.textContent).toBe(Copy.party.sound.off);
  });

  it("Take the room off this TV asks in the same row, Keep showing lit, Disconnect beside it; Keep keeps", async () => {
    const onLeave = vi.fn(() => Promise.resolve(true));
    mount({ kind: "tv", onLeave });
    key("a", document.body);
    key("ArrowRight");
    key("Enter");
    expect(row().textContent).toContain(Copy.party.disconnect.ask);
    expect(keys().map((b) => b.textContent)).toEqual([
      Copy.party.disconnect.keep,
      Copy.party.disconnect.confirm,
    ]);
    expect(lit()?.textContent).toBe(Copy.party.disconnect.keep);
    expect(document.activeElement).toBe(lit());
    // A second press, or a key held down repeating, keeps the room.
    key("Enter");
    expect(onLeave).not.toHaveBeenCalled();
    expect(row().textContent).not.toContain(Copy.party.disconnect.ask);
    expect(lit()?.textContent).toBe(Copy.party.disconnect.button);
    expect(isUp()).toBe(true);
  });

  it("Disconnect takes the room off, holding the row while it works", async () => {
    let done: (left: boolean) => void = () => {};
    const onLeave = vi.fn(() => new Promise<boolean>((r) => (done = r)));
    mount({ kind: "tv", onLeave });
    key("a", document.body);
    key("ArrowRight");
    key("Enter");
    key("ArrowRight");
    key("Enter");
    expect(onLeave).toHaveBeenCalledOnce();
    expect(row().textContent).toContain(Copy.party.disconnect.working);
    // Working: neither a quiet spell nor Escape puts it away, and a second press sends nothing.
    await wait(QUIET_MS * 2);
    key("Escape");
    expect(isUp()).toBe(true);
    key("Enter");
    expect(onLeave).toHaveBeenCalledOnce();
    // It could not: the row says so, and the question stands for another try.
    await act(async () => done(false));
    expect(row().textContent).toContain(Copy.party.disconnect.failed);
    expect(keys().map((b) => b.textContent)).toEqual([
      Copy.party.disconnect.keep,
      Copy.party.disconnect.confirm,
    ]);
  });

  it("Escape puts the question away first, then the row; with the row down it is left alone", () => {
    mount();
    key("a", document.body);
    key("ArrowRight");
    key("Enter");
    const first = key("Escape");
    expect(first.defaultPrevented).toBe(true);
    expect(row().textContent).not.toContain(Copy.party.disconnect.ask);
    expect(lit()?.textContent).toBe(Copy.party.disconnect.button);
    expect(isUp()).toBe(true);
    key("Escape");
    expect(isUp()).toBe(false);
    expect(row().contains(document.activeElement)).toBe(false);
    const down = key("Escape", document.body);
    expect(isUp()).toBe(false);
    expect(down.defaultPrevented).toBe(false);
  });

  it("six quiet seconds put the row away, a standing question with it; any key or move keeps it up", async () => {
    mount();
    key("a", document.body);
    await wait(QUIET_MS - 1000);
    key("ArrowRight");
    await wait(QUIET_MS - 1000);
    move();
    await wait(QUIET_MS - 1000);
    expect(isUp()).toBe(true);
    key("Enter");
    expect(row().textContent).toContain(Copy.party.disconnect.ask);
    await wait(QUIET_MS + 10);
    expect(isUp()).toBe(false);
    expect(row().textContent).not.toContain(Copy.party.disconnect.ask);
    // Raised again, it starts at the left.
    key("a", document.body);
    expect(lit()?.textContent).toBe(Copy.party.sound.on);
  });

  it("hides the mouse's cursor after the quiet seconds, and brings it back with the row", async () => {
    mount();
    expect(quiet()).toBe(false);
    await wait(QUIET_MS + 10);
    expect(quiet()).toBe(true);
    move();
    expect(quiet()).toBe(false);
    expect(isUp()).toBe(true);
    await wait(QUIET_MS + 10);
    expect(quiet()).toBe(true);
    key("a", document.body);
    expect(quiet()).toBe(false);
  });

  it("leaves keys meant for another control alone", () => {
    mount();
    const other = document.createElement("button");
    document.body.append(other);
    other.focus();
    const e = key("Enter", other);
    expect(isUp()).toBe(false);
    expect(e.defaultPrevented).toBe(false);
    other.remove();
  });

  it("ignores a key held with Ctrl, Alt or Cmd, the browser's own", () => {
    mount();
    act(() => {
      document.body.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "r",
          metaKey: true,
          bubbles: true,
        }),
      );
    });
    expect(isUp()).toBe(false);
  });

  describe("Full screen", () => {
    it("is a key where the browser can fill the screen, and asks it to", () => {
      const request = fullscreen(true);
      mount();
      expect(keys().map((b) => b.textContent)).toEqual([
        Copy.party.sound.on,
        Copy.party.controls.fullScreen,
        Copy.party.disconnect.button,
      ]);
      key("a", document.body);
      key("ArrowRight");
      key("Enter");
      expect(request).toHaveBeenCalledOnce();
    });

    it("is not offered where the browser cannot", () => {
      fullscreen(false);
      mount();
      expect(keyByText(Copy.party.controls.fullScreen)).toBeUndefined();
    });

    it("is not offered while the screen is already full, and comes back when it is not", () => {
      fullscreen(true, document.documentElement);
      mount();
      expect(keyByText(Copy.party.controls.fullScreen)).toBeUndefined();
      fullscreen(true, null);
      act(() => {
        document.dispatchEvent(new Event("fullscreenchange"));
      });
      expect(keyByText(Copy.party.controls.fullScreen)).toBeDefined();
    });
  });

  it("in a member's Party mode, the last key leaves it, at once and without asking", () => {
    const onExit = vi.fn();
    mount({ kind: "party", onExit });
    expect(keys().map((b) => b.textContent)).toEqual([
      Copy.party.sound.on,
      Copy.party.leave,
    ]);
    key("a", document.body);
    key("ArrowRight");
    key("Enter");
    expect(onExit).toHaveBeenCalledOnce();
    expect(row().textContent).not.toContain(Copy.party.disconnect.ask);
  });

  it("with nowhere to go, the row holds Sound alone", () => {
    mount(null);
    expect(keys().map((b) => b.textContent)).toEqual([Copy.party.sound.on]);
  });
});
