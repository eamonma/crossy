// @vitest-environment happy-dom
// The sidebar's way into the command menu: it shows the platform's own chord (read from the
// user agent, never typed), and pressing it opens the same menu the chord opens, game rows
// first inside a room, then hands focus back to the entry when the menu closes.
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import { SidebarMenu, SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { CommandMenu } from "./CommandMenu";
import { CommandMenuEntry } from "./CommandMenuEntry";
import { CommandMenuProvider, useCommands } from "./CommandMenuProvider";
import { gameGroup, navigateGroup } from "./groups";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const MAC_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
const WINDOWS_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function Surfaces() {
  useCommands([
    { id: "home", label: "Go home", group: navigateGroup, run: () => {} },
  ]);
  return null;
}

function Room() {
  useCommands([
    {
      id: "copy-link",
      label: "Copy invite link",
      group: gameGroup("Sunday"),
      run: () => {},
    },
  ]);
  return null;
}

let host: HTMLDivElement | null = null;
let root: Root | null = null;

function render(userAgent: string): void {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <CommandMenuProvider>
        <Surfaces />
        <SidebarProvider>
          <TooltipProvider>
            <SidebarMenu>
              <CommandMenuEntry />
            </SidebarMenu>
            <Room />
            <CommandMenu />
          </TooltipProvider>
        </SidebarProvider>
      </CommandMenuProvider>,
    ),
  );
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

function entry(): HTMLButtonElement {
  return [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (b) => b.textContent?.includes(Copy.shell.nav.search) === true,
  )!;
}

function input(): HTMLInputElement | null {
  return document.querySelector<HTMLInputElement>("[cmdk-input]");
}

describe("the sidebar's command menu entry", () => {
  it("shows the chord as Command-K on a Mac", () => {
    render(MAC_UA);
    expect(entry().querySelector("kbd")?.textContent).toBe("⌘K");
  });

  it("shows the chord as Ctrl+K off a Mac", () => {
    render(WINDOWS_UA);
    expect(entry().querySelector("kbd")?.textContent).toBe(
      Copy.command.shortcut.ctrl({ key: "K" }),
    );
  });

  it("opens the menu the chord opens, the room's rows first", () => {
    render(MAC_UA);
    expect(input()).toBeNull();
    act(() => entry().click());
    expect(input()).not.toBeNull();
    const headings = [...document.querySelectorAll("[cmdk-group-heading]")].map(
      (el) => el.textContent,
    );
    expect(headings).toEqual(["Sunday", Copy.command.group.navigate]);
  });

  it("hands focus back to the entry when the menu closes", async () => {
    render(MAC_UA);
    act(() => entry().click());
    expect(document.activeElement).toBe(input());
    act(() => {
      input()!.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Escape",
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(input()).toBeNull();
    expect(document.activeElement).toBe(entry());
  });
});
