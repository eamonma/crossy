// @vitest-environment happy-dom
// A paired TV takes the room off itself (PROTOCOL.md §12b, DELETE /screens/self) from quiet words in
// the corner opposite Sound. A TV remote has arrows and OK and nothing else, so the control is
// reached with the arrows, and one OK only asks: the question opens on Keep showing, so a second
// press, or a held OK repeating, keeps the room.
import { act, createRef } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import { ASK_IDLE_MS, TvLeave } from "./TvLeave";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let sound: HTMLButtonElement;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

function mount(onLeave: () => Promise<boolean>): void {
  const ref = createRef<HTMLButtonElement>();
  act(() =>
    root.render(
      <>
        <button ref={ref} type="button" className="tv-sound">
          Sound on
        </button>
        <TvLeave onLeave={onLeave} sound={ref} />
      </>,
    ),
  );
  sound = ref.current!;
}

const byText = (text: string): HTMLButtonElement | null =>
  [...host.querySelectorAll("button")].find((b) => b.textContent === text) ??
  null;
const key = (k: string) =>
  act(() => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent("keydown", { key: k, bubbles: true }),
    );
  });
const press = (b: HTMLButtonElement | null) => act(() => b?.click());

describe("the TV's Disconnect", () => {
  it("is reached from Sound with a remote's right arrow, and Sound again with its left", () => {
    mount(() => Promise.resolve(true));
    const open = byText(Copy.party.disconnect.button);
    expect(open).not.toBeNull();
    act(() => sound.focus());
    key("ArrowRight");
    expect(document.activeElement).toBe(open);
    key("ArrowLeft");
    expect(document.activeElement).toBe(sound);
  });

  it("only asks on the first OK, and lands on Keep showing so a second OK keeps the room", () => {
    const onLeave = vi.fn(() => Promise.resolve(true));
    mount(onLeave);
    press(byText(Copy.party.disconnect.button));
    expect(host.textContent).toContain(Copy.party.disconnect.ask);
    expect(document.activeElement).toBe(byText(Copy.party.disconnect.keep));
    press(document.activeElement as HTMLButtonElement);
    expect(onLeave).not.toHaveBeenCalled();
    expect(host.textContent).not.toContain(Copy.party.disconnect.ask);
    expect(document.activeElement).toBe(byText(Copy.party.disconnect.button));
  });

  it("disconnects when the question is answered with the left arrow and OK", async () => {
    let done: (left: boolean) => void = () => {};
    const onLeave = vi.fn(() => new Promise<boolean>((r) => (done = r)));
    mount(onLeave);
    press(byText(Copy.party.disconnect.button));
    key("ArrowLeft");
    expect(document.activeElement).toBe(byText(Copy.party.disconnect.confirm));
    press(document.activeElement as HTMLButtonElement);
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain(Copy.party.disconnect.working);
    // A held OK repeats: the leave in flight is not sent again.
    press(byText(Copy.party.disconnect.working));
    expect(onLeave).toHaveBeenCalledTimes(1);
    await act(async () => done(true));
  });

  it("says so when it could not disconnect, and keeps the question open to try again", async () => {
    const onLeave = vi.fn(() => Promise.resolve(false));
    mount(onLeave);
    press(byText(Copy.party.disconnect.button));
    await act(async () => byText(Copy.party.disconnect.confirm)?.click());
    expect(host.textContent).toContain(Copy.party.disconnect.failed);
    expect(byText(Copy.party.disconnect.confirm)).not.toBeNull();
    await act(async () => byText(Copy.party.disconnect.confirm)?.click());
    expect(onLeave).toHaveBeenCalledTimes(2);
  });

  it("puts the question away on a remote's Back", () => {
    mount(() => Promise.resolve(true));
    press(byText(Copy.party.disconnect.button));
    key("Escape");
    expect(host.textContent).not.toContain(Copy.party.disconnect.ask);
    expect(document.activeElement).toBe(byText(Copy.party.disconnect.button));
  });

  it("puts the question away by itself when nobody answers it", () => {
    vi.useFakeTimers();
    mount(() => Promise.resolve(true));
    press(byText(Copy.party.disconnect.button));
    act(() => vi.advanceTimersByTime(ASK_IDLE_MS - 1));
    expect(host.textContent).toContain(Copy.party.disconnect.ask);
    act(() => vi.advanceTimersByTime(1));
    expect(host.textContent).not.toContain(Copy.party.disconnect.ask);
  });
});
