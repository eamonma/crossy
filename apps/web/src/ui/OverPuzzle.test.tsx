// @vitest-environment happy-dom
// The sidebar over a puzzle open in the Studio: it rests as icons, opens over the puzzle and takes
// the keyboard, and gives it back when it goes, so a letter typed after it lands where the maker was.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CommandMenuProvider } from "../commands/CommandMenuProvider";
import { createMockIdentity } from "../identity";
import type { Route } from "../nav";
import { AppShell } from "./AppShell";
import { ThemeProvider } from "./useTheme";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const identity = createMockIdentity({
  initialSession: {
    userId: "u1",
    displayName: "Ada",
    isAnonymous: false,
    avatarUrl: null,
    features: ["studio"],
  },
});
const PUZZLE: Route = { kind: "studio", puzzleId: "p1" };

let host: HTMLElement;
let root: Root;
let went: string[];
beforeEach(() => {
  went = [];
  window.localStorage.clear();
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
            params={new URLSearchParams()}
            navigate={(to) => went.push(to)}
            identity={identity}
            games={{ phase: "ready", data: [] }}
            reloadGames={() => {}}
          >
            <div role="grid" tabIndex={0} />
            <input aria-label="Clue" />
          </AppShell>
        </CommandMenuProvider>
      </ThemeProvider>,
    ),
  );

const $ = (selector: string) => host.querySelector<HTMLElement>(selector)!;
const sidebar = () => $('[data-slot="sidebar-container"]');
const opened = () => $('[data-slot="sidebar"]').dataset["state"] === "expanded";
const key = (name: string, held: KeyboardEventInit = {}): Promise<Event> =>
  act(async () => {
    const event = new KeyboardEvent("keydown", {
      key: name,
      bubbles: true,
      cancelable: true,
      ...held,
    });
    document.activeElement!.dispatchEvent(event);
    return event;
  }) as Promise<Event>;
const toggle = () => key("b", { ctrlKey: true });
const press = (on: Element): Promise<boolean> =>
  act(async () => {
    on.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    return on.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
    );
  }) as Promise<boolean>;

describe("the sidebar over an open puzzle", () => {
  it("rests as icons there and keeps its place under the list", async () => {
    await show(PUZZLE);
    expect(opened()).toBe(false);
    await show({ kind: "studio" });
    expect(opened()).toBe(true);
  });

  it("takes the keyboard when it opens, and gives it back when it closes", async () => {
    await show(PUZZLE);
    for (const from of [$('[role="grid"]'), $("input")]) {
      from.focus();
      await toggle();
      expect(opened()).toBe(true);
      expect(sidebar().contains(document.activeElement)).toBe(true);
      expect(document.activeElement?.textContent).toBe("Studio");
      await toggle();
      expect(opened()).toBe(false);
      expect(document.activeElement).toBe(from);
    }
  });

  // A name with nothing drawn would still be the topmost layer, and the next Escape would be its.
  it("opens no name over a row that shows its own", async () => {
    await show(PUZZLE);
    $('[role="grid"]').focus();
    await toggle();
    expect(document.querySelector('[data-slot="tooltip-content"]')).toBeNull();
    await toggle();
    expect(document.querySelector('[data-slot="tooltip-content"]')).toBeNull();
  });

  it("closes on Escape, and on a press on the puzzle", async () => {
    await show(PUZZLE);
    $('[role="grid"]').focus();
    await toggle();
    await key("Escape");
    expect(opened()).toBe(false);
    expect(document.activeElement).toBe($('[role="grid"]'));
    await toggle();
    await press($("input"));
    expect(opened()).toBe(false);
    // The press itself goes on to do what it does.
    expect(document.activeElement).toBe($('[role="grid"]'));
  });

  it("a press on its bare ground leaves the keyboard where it was", async () => {
    await show(PUZZLE);
    expect(await press($('[data-slot="sidebar-footer"]'))).toBe(false);
    expect(await press($('[data-slot="sidebar-header"] li button'))).toBe(true);
    // On any other page the browser does as it does.
    await show({ kind: "home" });
    expect(await press($('[data-slot="sidebar-footer"]'))).toBe(true);
  });

  it("leaves nothing behind: another page has the sidebar the person chose", async () => {
    await show(PUZZLE);
    await toggle();
    await show({ kind: "puzzles" });
    expect(opened()).toBe(true);
    await show({ kind: "studio", puzzleId: "p2" });
    expect(opened()).toBe(false);
    expect(window.localStorage.getItem("crossy-sidebar")).toBeNull();
  });
});
