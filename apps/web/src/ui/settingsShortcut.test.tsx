// @vitest-environment happy-dom
// Settings from the keyboard, in the shell itself: ⌘⇧, (Ctrl+Shift+, off a Mac) goes where the
// command menu's Settings row goes, from any page, a text field and an open puzzle included, and
// closes whatever list was open over the page. On Settings there is nowhere to go.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CommandMenuProvider } from "../commands/CommandMenuProvider";
import { createMockIdentity } from "../identity";
import { settingsHref } from "../nav";
import type { Route } from "../nav";
import { isMacPlatform } from "../shortcuts/chords";
import { AppShell } from "./AppShell";
import { ThemeProvider } from "./useTheme";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mac = isMacPlatform(navigator.userAgent);
const mod = { metaKey: mac, ctrlKey: !mac };
const params = new URLSearchParams("api=http://api.test");
const identity = createMockIdentity({
  initialSession: {
    userId: "u1",
    displayName: "Ada",
    isAnonymous: false,
    avatarUrl: null,
    features: ["studio"],
  },
});

let host: HTMLElement;
let root: Root;
let went: string[];
beforeEach(() => {
  went = [];
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

const show = (route: Route): Promise<void> =>
  act(async () =>
    root.render(
      <ThemeProvider>
        <CommandMenuProvider>
          <AppShell
            route={route}
            params={params}
            navigate={(to) => went.push(to)}
            identity={identity}
            games={{ phase: "ready", data: [] }}
            reloadGames={() => {}}
          >
            {/* A field that keeps its keys to itself, as some do. */}
            <input
              aria-label="Clue"
              onKeyDown={(e) => {
                e.stopPropagation();
              }}
            />
          </AppShell>
        </CommandMenuProvider>
      </ThemeProvider>,
    ),
  );

const press = (
  init: KeyboardEventInit,
  on: Element = document.body,
): Promise<KeyboardEvent> =>
  act(async () => {
    const event = new KeyboardEvent("keydown", {
      bubbles: true,
      cancelable: true,
      ...init,
    });
    on.dispatchEvent(event);
    return event;
  }) as Promise<KeyboardEvent>;
const chord = { key: "<", code: "Comma", shiftKey: true, ...mod };
const dialog = () => document.querySelector("[role=dialog]");

describe("⌘⇧, opens Settings", () => {
  it("from Home, a room and an open puzzle, keeping what the address carries", async () => {
    const routes: Route[] = [
      { kind: "home" },
      { kind: "game", gameId: "g1" },
      { kind: "studio", puzzleId: "p1" },
    ];
    for (const route of routes) {
      went = [];
      await show(route);
      const event = await press(chord);
      expect(went, route.kind).toEqual([settingsHref(params)]);
      expect(event.defaultPrevented).toBe(true);
    }
  });

  it("from a text field, even one that keeps its keys to itself", async () => {
    await show({ kind: "home" });
    await press(chord, host.querySelector("input")!);
    expect(went).toEqual([settingsHref(params)]);
  });

  it("once, however long the keys are held", async () => {
    await show({ kind: "home" });
    await press(chord);
    await press({ ...chord, repeat: true });
    expect(went).toHaveLength(1);
  });

  it("never without the modifier, or without Shift", async () => {
    await show({ kind: "home" });
    await press({ key: "<", code: "Comma", shiftKey: true });
    await press({ key: ",", code: "Comma", ...mod });
    await press({ key: ",", code: "Comma" });
    expect(went).toEqual([]);
  });

  it("does nothing on Settings", async () => {
    await show({ kind: "settings" });
    await press(chord);
    expect(went).toEqual([]);
  });

  it("closes the shortcuts list or the command menu it was pressed over", async () => {
    await show({ kind: "home" });
    for (const key of ["/", "k"]) {
      went = [];
      await press({ key, ...mod });
      expect(dialog(), key).not.toBeNull();
      await press(chord, document.activeElement!);
      expect(went, key).toEqual([settingsHref(params)]);
      expect(dialog(), key).toBeNull();
    }
  });
});
