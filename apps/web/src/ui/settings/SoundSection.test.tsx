// @vitest-environment happy-dom
// The switch for the sound of a finish: off in a browser that never chose, kept once chosen, and heard softly once
// as it is turned on.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import { FINISH_SOUND_KEY } from "../../finishSound/choice";
import { SoundSection } from "./SoundSection";

const playPiece = vi.hoisted(() => vi.fn());
vi.mock("../../finishSound/speaker", () => ({ playPiece }));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const C = Copy.settings.sound;
let host: HTMLDivElement;
let root: Root;
const mount = () => act(async () => root.render(<SoundSection />));
const toggle = (): HTMLButtonElement =>
  host.querySelector<HTMLButtonElement>("[role=switch]")!;
const press = () => act(async () => toggle().click());

beforeEach(() => {
  localStorage.clear();
  playPiece.mockReset();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe("Sound in Settings", () => {
  it("starts off, named for what it does, and says so", async () => {
    await mount();
    expect(toggle().getAttribute("aria-checked")).toBe("false");
    const named = toggle().getAttribute("aria-labelledby")!;
    expect(host.querySelector(`#${named}`)!.textContent).toBe(C.finish.title);
    expect(host.textContent).toContain(C.finish.off);
    expect(playPiece).not.toHaveBeenCalled();
  });

  it("turning it on plays the piece once, softly, and keeps the choice", async () => {
    const stop = vi.fn();
    playPiece.mockResolvedValue({ stop, over: new Promise(() => {}) });
    await mount();
    await press();
    expect(playPiece).toHaveBeenCalledTimes(1);
    expect((playPiece.mock.calls[0]![1] as { loud: number }).loud).toBeLessThan(
      0.5,
    );
    expect(localStorage.getItem(FINISH_SOUND_KEY)).toBe("on");
    expect(host.textContent).toContain(C.finish.on);
    await press();
    expect(stop).toHaveBeenCalledTimes(1);
    expect(playPiece).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(FINISH_SOUND_KEY)).toBe("off");
  });

  it("is silent when turned off, or left, before the files have come", async () => {
    const stop = vi.fn();
    let come: (made: object) => void = () => {};
    playPiece.mockReturnValue(new Promise((done) => (come = done)));
    await mount();
    await press();
    await press();
    await act(async () => come({ stop, over: new Promise(() => {}) }));
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("reads what was chosen before", async () => {
    localStorage.setItem(FINISH_SOUND_KEY, "on");
    await mount();
    expect(toggle().getAttribute("aria-checked")).toBe("true");
  });
});
