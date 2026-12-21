// @vitest-environment happy-dom
// The line that says why the TV's solve screen switched: shown the first time for each reason in a
// room, leaving on its own, and never again for that reason in that room, a reload included.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import { SwitchToast, TOAST_DELAY_MS, TOAST_MS } from "./SwitchToast";
import type { SolveView } from "./switchReason";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const ROLL: SolveView = { phase: "solving", mode: "roll", option: false };
const QUIET: SolveView = { phase: "stall", mode: "open", option: false };
const ON: SolveView = { phase: "solving", mode: "open", option: true };

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

function show(
  view: SolveView,
  room: string | null = "room-a",
  reduced = false,
) {
  act(() =>
    root.render(<SwitchToast view={view} room={room} reduced={reduced} />),
  );
}

function toast(): string | null {
  return host.querySelector(".tv-toast")?.textContent ?? null;
}

function wait(ms: number) {
  act(() => vi.advanceTimersByTime(ms));
}

describe("SwitchToast", () => {
  it("says why the first time the room goes quiet, then leaves on its own", () => {
    show(ROLL);
    expect(toast()).toBeNull();
    show(QUIET);
    expect(toast()).toBe(Copy.party.reason.quiet);
    expect(host.querySelector(".tv-toast")?.getAttribute("role")).toBe(
      "status",
    );
    wait(TOAST_DELAY_MS + TOAST_MS);
    expect(toast()).toBeNull();
  });

  it("stays silent the next time the room goes quiet", () => {
    show(ROLL);
    show(QUIET);
    wait(TOAST_DELAY_MS + TOAST_MS);
    show(ROLL);
    expect(toast()).toBe(Copy.party.reason.typing);
    wait(TOAST_DELAY_MS + TOAST_MS);
    show(QUIET);
    expect(toast()).toBeNull();
    show(ROLL);
    expect(toast()).toBeNull();
  });

  it("explains each reason once: a phone's switch is its own first time", () => {
    show(ROLL);
    show(QUIET);
    wait(TOAST_DELAY_MS + TOAST_MS);
    show(ROLL);
    show(ON);
    expect(toast()).toBe(Copy.party.reason.openOn);
    show(ROLL);
    expect(toast()).toBe(Copy.party.reason.openOff);
  });

  it("remembers across a reload, per room", () => {
    show(ROLL);
    show(QUIET);
    act(() => root.unmount());
    root = createRoot(host);
    show(ROLL);
    show(QUIET);
    expect(toast()).toBeNull();

    act(() => root.unmount());
    root = createRoot(host);
    show(ROLL, "room-b");
    show(QUIET, "room-b");
    expect(toast()).toBe(Copy.party.reason.quiet);
  });

  it("says nothing on its first frame: a TV that opens on the open clues did not switch", () => {
    show(QUIET);
    expect(toast()).toBeNull();
  });

  it("into the clue view it stands in the head's band, clear of every clue; back to the roll it stays low", () => {
    show(ROLL);
    show(QUIET);
    expect(host.querySelector(".tv-toast")?.getAttribute("data-at")).toBe(
      "head",
    );
    wait(TOAST_DELAY_MS + TOAST_MS);
    show(ROLL);
    expect(toast()).toBe(Copy.party.reason.typing);
    expect(host.querySelector(".tv-toast")?.getAttribute("data-at")).toBe(
      "foot",
    );
  });

  it("holds still under Reduce Motion, and still leaves on its own", () => {
    show(ROLL, "room-a", true);
    show(QUIET, "room-a", true);
    const el = host.querySelector(".tv-toast");
    expect(el?.getAttribute("data-reduced")).not.toBeNull();
    wait(TOAST_MS);
    expect(toast()).toBeNull();
  });
});
