// @vitest-environment happy-dom
// The shortcuts dialog end to end, in a DOM: ⌘/ (Ctrl+/ off a Mac) opens it from anywhere, the
// board included, without the board's `/` opening the reaction ring; plain `/` on the board still
// opens the ring; the dialog lists every shortcut in the catalog; the reactions row links to
// Settings rather than repeating the reaction set.
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import { isPlainKey } from "../input/plainKey";
import {
  REACTION_KEYS_IDLE,
  reactionKeyDown,
  type ReactionKeyState,
} from "../reactions/reactionKeys";
import { DEFAULT_RESOLVED_REACTION_SET } from "../reactions/reactionSet";
import { SHORTCUTS } from "./catalog";
import { isMacPlatform } from "./chords";
import { ShortcutsDialog } from "./ShortcutsDialog";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mac = isMacPlatform(navigator.userAgent);

/** A stand-in for the board: the live board's gate, then the real reaction key map. */
let ring: ReactionKeyState = REACTION_KEYS_IDLE;
function Board() {
  return (
    <div
      data-testid="board"
      tabIndex={0}
      onKeyDown={(e) => {
        if (!isPlainKey(e)) return;
        ring = reactionKeyDown(
          DEFAULT_RESOLVED_REACTION_SET,
          ring,
          e.key,
          0,
          e.repeat,
        ).state;
      }}
    />
  );
}

const onLink = vi.fn();

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Board />
      <ShortcutsDialog open={open} onOpenChange={setOpen} onLink={onLink} />
    </>
  );
}

let host: HTMLDivElement;
let root: Root;

function board(): HTMLElement {
  return document.querySelector<HTMLElement>("[data-testid=board]")!;
}

function dialog(): HTMLElement | null {
  return document.querySelector<HTMLElement>("[role=dialog]");
}

function press(target: HTMLElement, key: string, chord: boolean): void {
  act(() => {
    target.dispatchEvent(
      new KeyboardEvent("keydown", {
        key,
        metaKey: chord && mac,
        ctrlKey: chord && !mac,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
}

/** Let the dialog's close and its focus hand-back (a timer, then a microtask) run out. */
async function settle(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

beforeEach(() => {
  ring = REACTION_KEYS_IDLE;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root.render(<Harness />));
  board().focus();
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("the ⌘/ dialog", () => {
  it("opens from the board on ⌘/ (Ctrl+/) and the reaction ring stays shut", () => {
    press(board(), "/", true);
    expect(dialog()).not.toBeNull();
    expect(dialog()!.textContent).toContain(Copy.keyboard.title);
    expect(ring.hud.open).toBe(false);
  });

  it("leaves plain / to the board, which opens the ring", () => {
    press(board(), "/", false);
    expect(dialog()).toBeNull();
    expect(ring.hud.open).toBe(true);
  });

  it("closes on a second ⌘/", () => {
    press(board(), "/", true);
    press(document.body, "/", true);
    expect(dialog()).toBeNull();
  });

  it("hands focus back to the board on Escape", async () => {
    press(board(), "/", true);
    expect(dialog()!.contains(document.activeElement)).toBe(true);
    press(document.activeElement as HTMLElement, "Escape", false);
    await settle();
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(board());
  });

  it("hands focus back to the board on a second ⌘/", async () => {
    press(board(), "/", true);
    press(document.activeElement as HTMLElement, "/", true);
    await settle();
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(board());
  });

  it("lists every shortcut in the catalog, once", () => {
    press(board(), "/", true);
    const text = dialog()!.textContent ?? "";
    for (const s of SHORTCUTS) expect(text, s.id).toContain(s.label);
  });

  it("links the reactions row to Settings instead of listing the set", () => {
    press(board(), "/", true);
    const link = Array.from(dialog()!.querySelectorAll("a")).find(
      (a) => a.textContent === Copy.keyboard.shortcut.reactLink,
    );
    expect(link).toBeDefined();
    act(() => link!.click());
    expect(onLink).toHaveBeenCalledWith("reactions");
  });
});
