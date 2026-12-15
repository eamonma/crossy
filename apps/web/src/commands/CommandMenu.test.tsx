// @vitest-environment happy-dom
// The command menu end to end, in a DOM: the shortcut opens it from anywhere (the board
// included) without typing a K, a surface's commands live exactly as long as the surface,
// typing filters through cmdk, Enter runs the chosen command's own handler after the menu
// closes, and Escape hands focus back to where it was, as does a dialog a command opens.
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { CommandMenu } from "./CommandMenu";
import { CommandMenuProvider, useCommands } from "./CommandMenuProvider";
import { isMacPlatform } from "./hotkey";
import { gameGroup, navigateGroup } from "./groups";
import type { Command } from "./types";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mac = isMacPlatform(navigator.userAgent);

const handlers = {
  home: vi.fn(),
  room: vi.fn(),
  copyLink: vi.fn(),
  check: vi.fn(),
  jump: vi.fn(),
  prepare: vi.fn(),
};

const clues = [
  { id: "across-1", label: "Opposite of west", tag: "1A" },
  { id: "across-14", label: "River through Paris", tag: "14A" },
  { id: "down-14", label: "Bread unit", tag: "14D" },
];

function GameSurface() {
  const group = gameGroup("Sunday");
  const commands: Command[] = [
    {
      id: "clue",
      label: "Go to clue",
      group,
      page: {
        id: "clues",
        placeholder: "Type a number",
        items: clues.map((c) => ({
          id: c.id,
          label: c.label,
          tag: c.tag,
          keywords: [c.tag],
          run: () => handlers.jump(c.id),
        })),
      },
    },
    {
      id: "check",
      label: "Check puzzle",
      group,
      disabled: true,
      hint: "3 empty",
      run: handlers.check,
    },
    {
      id: "copy-link",
      label: "Copy invite link",
      keywords: ["invite", "link"],
      group,
      prepare: handlers.prepare,
      run: handlers.copyLink,
    },
  ];
  useCommands(commands);
  return null;
}

/** A shell command that opens a dialog with no trigger, as Show keyboard shortcuts and End game do. */
function ShellSurface() {
  const [open, set] = useState(false);
  useCommands([
    { id: "home", label: "Go home", group: navigateGroup, run: handlers.home },
    {
      id: "dialog",
      label: "Show a dialog",
      group: navigateGroup,
      run: () => set(true),
    },
    {
      id: "solved",
      label: "Solved rooms",
      group: navigateGroup,
      page: {
        id: "solved-rooms",
        placeholder: "Search solved rooms",
        searchable: true,
        items: [
          {
            id: "room-stumper",
            label: "Saturday stumper",
            run: () => handlers.room("stumper"),
          },
        ],
      },
    },
  ]);
  return (
    <Dialog open={open} onOpenChange={set}>
      <DialogContent>
        <DialogTitle>Dialog</DialogTitle>
        <DialogDescription>Opened by a command</DialogDescription>
      </DialogContent>
    </Dialog>
  );
}

/** A stand-in for the board: it takes letters the way the grid does, ignoring chords. */
function Board({ typed }: { typed: string[] }) {
  return (
    <div
      data-testid="board"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        typed.push(e.key);
      }}
    />
  );
}

let host: HTMLDivElement;
let root: Root;
let setGame: (on: boolean) => void = () => {};
let typed: string[] = [];

function Harness() {
  const [game, set] = useState(true);
  setGame = set;
  return (
    <CommandMenuProvider>
      <ShellSurface />
      {game && <GameSurface />}
      <Board typed={typed} />
      <CommandMenu />
    </CommandMenuProvider>
  );
}

function board(): HTMLElement {
  return document.querySelector<HTMLElement>("[data-testid=board]")!;
}

function input(): HTMLInputElement | null {
  return document.querySelector<HTMLInputElement>("[cmdk-input]");
}

function items(): string[] {
  return [...document.querySelectorAll("[cmdk-item]")].map(
    (el) => el.textContent ?? "",
  );
}

function press(target: Element, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    bubbles: true,
    cancelable: true,
    ...init,
  });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

function openMenu(from: Element = board()): KeyboardEvent {
  return press(
    from,
    mac ? { key: "k", metaKey: true } : { key: "k", ctrlKey: true },
  );
}

function type(value: string): void {
  const el = input()!;
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )!.set!;
  act(() => {
    setter.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

/** Let the dialog's close and its focus hand-back (a timer, then a microtask) run out. */
async function settle(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

beforeEach(() => {
  typed = [];
  for (const h of Object.values(handlers)) h.mockReset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root.render(<Harness />));
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = "";
});

describe("opening the command menu", () => {
  it("opens on the shortcut from the board, and the board never sees the K", () => {
    board().focus();
    const event = openMenu();
    expect(input()).not.toBeNull();
    expect(event.defaultPrevented).toBe(true);
    expect(typed).toEqual([]);
  });

  it("leaves plain letters to the board", () => {
    board().focus();
    press(board(), { key: "k" });
    press(board(), { key: "a" });
    expect(input()).toBeNull();
    expect(typed).toEqual(["k", "a"]);
  });

  it("closes on Escape and hands focus back to where it was", async () => {
    board().focus();
    openMenu();
    expect(document.activeElement).not.toBe(board());
    press(input()!, { key: "Escape" });
    await settle();
    expect(input()).toBeNull();
    expect(document.activeElement).toBe(board());
  });
});

describe("what the menu lists", () => {
  it("lists the game's group first, headed by the room's name", () => {
    openMenu();
    const headings = [...document.querySelectorAll("[cmdk-group-heading]")].map(
      (el) => el.textContent,
    );
    expect(headings).toEqual(["Sunday", Copy.command.group.navigate]);
  });

  it("shows a surface's commands while it is mounted and drops them after", async () => {
    openMenu();
    expect(items().some((t) => t.includes("Copy invite link"))).toBe(true);
    press(input()!, { key: "Escape" });
    await settle();

    act(() => setGame(false));
    openMenu();
    expect(items().some((t) => t.includes("Copy invite link"))).toBe(false);
    expect(items().some((t) => t.includes("Go home"))).toBe(true);
  });
});

describe("running a command", () => {
  it("filters as you type and runs the chosen command's handler on Enter", async () => {
    openMenu();
    type("invite");
    expect(items()).toEqual(["Copy invite link"]);
    press(input()!, { key: "Enter" });
    await settle();
    expect(handlers.copyLink).toHaveBeenCalledOnce();
    expect(handlers.home).not.toHaveBeenCalled();
    expect(input()).toBeNull();
  });

  it("never runs a disabled command", async () => {
    openMenu();
    type("check");
    press(input()!, { key: "Enter" });
    await settle();
    expect(handlers.check).not.toHaveBeenCalled();
  });

  it("opens a nested page, filters it, and runs the picked row", async () => {
    openMenu();
    type("go to clue");
    press(input()!, { key: "Enter" });
    expect(input()!.placeholder).toBe("Type a number");
    expect(input()!.value).toBe("");
    expect(document.activeElement).toBe(input());
    type("14A");
    expect(items()[0]).toContain("River through Paris");
    press(input()!, { key: "Enter" });
    await settle();
    expect(handlers.jump).toHaveBeenCalledWith("across-14");
  });

  it("hands focus back to the board when a dialog the command opened closes", async () => {
    board().focus();
    openMenu();
    type("show a dialog");
    press(input()!, { key: "Enter" });
    await settle();
    const dialog = document.querySelector<HTMLElement>("[role=dialog]")!;
    expect(dialog.textContent).toContain("Opened by a command");
    expect(dialog.contains(document.activeElement)).toBe(true);
    press(document.activeElement!, { key: "Escape" });
    await settle();
    expect(document.querySelector("[role=dialog]")).toBeNull();
    expect(document.activeElement).toBe(board());
  });

  it("leaves a nested page on Backspace in an empty search", () => {
    openMenu();
    type("go to clue");
    press(input()!, { key: "Enter" });
    expect(input()!.placeholder).toBe("Type a number");
    press(input()!, { key: "Backspace" });
    expect(input()!.placeholder).toBe(Copy.command.placeholder);
  });
});

describe("searching inside a page from the first page", () => {
  it("lists no row of a searchable page until something is typed", () => {
    openMenu();
    expect(items().some((t) => t.includes("Saturday stumper"))).toBe(false);
  });

  it("finds a searchable page's row by name and runs it", async () => {
    openMenu();
    type("stumper");
    expect(items()).toEqual(["Saturday stumper"]);
    press(input()!, { key: "Enter" });
    await settle();
    expect(handlers.room).toHaveBeenCalledWith("stumper");
  });

  it("keeps an ordinary page's rows on their page", () => {
    openMenu();
    type("Paris");
    expect(items()).toEqual([]);
  });
});

describe("preparing commands as the menu opens", () => {
  it("prepares once per open, before anything is chosen, and never while closed", async () => {
    expect(handlers.prepare).not.toHaveBeenCalled();
    openMenu();
    expect(handlers.prepare).toHaveBeenCalledOnce();
    type("invite");
    expect(handlers.prepare).toHaveBeenCalledOnce();
    expect(handlers.copyLink).not.toHaveBeenCalled();
    openMenu();
    await settle();
    openMenu();
    expect(handlers.prepare).toHaveBeenCalledTimes(2);
  });
});
