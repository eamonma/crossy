// The shell's command menu rows, present everywhere in the signed-in app: the places the
// sidebar leads to, the person's rooms from the sidebar's own read in the sidebar's order, the
// sidebar toggle with its shortcut, and the three theme choices.
import { Copy } from "@crossy/copy/web";
import { describe, expect, it, vi } from "vitest";
import { shellCommands } from "./shellCommands";
import type { ShellCommandInput } from "./shellCommands";
import type { GameSummary } from "./homeData";
import type { Command } from "../commands/types";

function game(gameId: string, extra: Partial<GameSummary> = {}): GameSummary {
  return {
    gameId,
    name: gameId,
    role: "host",
    createdAt: "2026-12-01T00:00:00Z",
    createdBy: "me",
    memberCount: 1,
    completedAt: null,
    abandonedAt: null,
    ...extra,
  } as GameSummary;
}

function input(overrides: Partial<ShellCommandInput> = {}): ShellCommandInput {
  return {
    routeKind: "home",
    activeGameId: null,
    games: {
      phase: "ready",
      data: [
        game("solved", {
          completedAt: "2026-12-03T00:00:00Z",
          createdAt: "2026-12-03T00:00:00Z",
        }),
        game("live-old", { createdAt: "2026-12-01T00:00:00Z" }),
        game("ended", {
          abandonedAt: "2026-12-04T00:00:00Z",
          createdAt: "2026-12-04T00:00:00Z",
        }),
        game("live-new", { createdAt: "2026-12-02T00:00:00Z" }),
      ],
    },
    now: new Date("2026-12-14T00:00:00Z"),
    sidebarOpen: true,
    mac: true,
    theme: "system",
    on: {
      home: () => {},
      puzzles: () => {},
      newGame: () => {},
      settings: () => {},
      room: () => {},
      toggleSidebar: () => {},
      theme: () => {},
      shortcuts: () => {},
    },
    ...overrides,
  };
}

function shown(commands: readonly Command[], group?: string): Command[] {
  return commands.filter(
    (c) => c.when !== false && (group === undefined || c.group.id === group),
  );
}

describe("rooms in the command menu", () => {
  it("lists live rooms first, then solved, then ended, in the sidebar's order", () => {
    expect(shown(shellCommands(input()), "rooms").map((c) => c.label)).toEqual([
      "live-new",
      "live-old",
      "solved",
      "ended",
    ]);
  });

  it("leaves out the room you are in", () => {
    const rooms = shown(
      shellCommands(input({ routeKind: "game", activeGameId: "live-new" })),
      "rooms",
    );
    expect(rooms.map((c) => c.label)).not.toContain("live-new");
  });

  it("opens the room through the shell's navigation", () => {
    const room = vi.fn();
    const first = shown(
      shellCommands(input({ on: { ...input().on, room } })),
      "rooms",
    )[0]!;
    first.run?.();
    expect(room).toHaveBeenCalledWith("live-new");
  });

  it("lists no rooms until the read is in", () => {
    expect(
      shown(shellCommands(input({ games: { phase: "loading" } })), "rooms"),
    ).toEqual([]);
  });
});

describe("places and preferences", () => {
  it("offers every place but the one you are on", () => {
    const labels = shown(shellCommands(input()), "navigate").map(
      (c) => c.label,
    );
    expect(labels).toEqual([
      Copy.command.nav.newGame,
      Copy.command.nav.puzzles,
      Copy.command.nav.settings,
    ]);
  });

  it("names the sidebar toggle by what it will do, with ⌘B or Ctrl+B", () => {
    const open = shellCommands(input()).find((c) => c.id === "shell.sidebar")!;
    expect(open.label).toBe(Copy.command.sidebar.hide);
    expect(open.shortcut).toBe("⌘B");
    const closed = shellCommands(
      input({ sidebarOpen: false, mac: false }),
    ).find((c) => c.id === "shell.sidebar")!;
    expect(closed.label).toBe(Copy.command.sidebar.show);
    expect(closed.shortcut).toBe(Copy.command.shortcut.ctrl({ key: "B" }));
  });

  it("lists Keyboard shortcuts with the catalog's own chord, ⌘/ or Ctrl+/, and opens the list", () => {
    const shortcuts = vi.fn();
    const row = shellCommands(input({ on: { ...input().on, shortcuts } })).find(
      (c) => c.id === "shell.shortcuts",
    )!;
    expect(row.label).toBe(Copy.keyboard.shortcut.shortcuts);
    expect(row.shortcut).toBe("⌘/");
    row.run?.();
    expect(shortcuts).toHaveBeenCalledOnce();
    const ctrl = shellCommands(input({ mac: false })).find(
      (c) => c.id === "shell.shortcuts",
    )!;
    expect(ctrl.shortcut).toBe(Copy.command.shortcut.ctrl({ key: "/" }));
  });

  it("checks the current theme choice and sets the one picked", () => {
    const theme = vi.fn();
    const rows = shellCommands(
      input({ theme: "dark", on: { ...input().on, theme } }),
    ).filter((c) => c.id.startsWith("shell.theme."));
    expect(rows.map((c) => [c.id, c.checked === true])).toEqual([
      ["shell.theme.light", false],
      ["shell.theme.dark", true],
      ["shell.theme.system", false],
    ]);
    rows[0]!.run?.();
    expect(theme).toHaveBeenCalledWith("light");
  });
});
