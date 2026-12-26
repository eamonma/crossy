// The shell's command menu rows, present everywhere in the signed-in app: the places the
// sidebar leads to, the person's live rooms from the sidebar's own read (a few, then a More
// rooms page) with solved and ended rooms in folders, the
// sidebar toggle with its shortcut, and the three theme choices.
import { Copy } from "@crossy/copy/web";
import { describe, expect, it, vi } from "vitest";
import { LIVE_ROOMS_SHOWN, shellCommands } from "./shellCommands";
import type { ShellCommandInput } from "./shellCommands";
import type { GameSummary } from "./homeData";
import type { Command } from "../commands/types";
import {
  gameGroup,
  navigateGroup,
  preferencesGroup,
  roomsGroup,
} from "../commands/groups";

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
    studio: false,
    overPuzzle: false,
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
      studio: () => {},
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
  it("lists rooms after every action, so actions and the room you are in lead", () => {
    const rooms = roomsGroup.rank;
    for (const g of [gameGroup("x"), navigateGroup, preferencesGroup])
      expect(g.rank).toBeLessThan(rooms);
  });

  it("lists live rooms at the top in the sidebar's order, and no finished room", () => {
    const labels = shown(shellCommands(input()), "rooms").map((c) => c.label);
    expect(labels).toEqual([
      "live-new",
      "live-old",
      Copy.command.rooms.solved,
      Copy.command.rooms.ended,
    ]);
  });

  it("gathers solved and ended rooms into one folder each, a page with its count", () => {
    const rooms = shown(shellCommands(input()), "rooms");
    const solved = rooms.find((c) => c.label === Copy.command.rooms.solved)!;
    expect(solved.hint).toBe("1");
    expect(solved.page!.placeholder).toBe(Copy.command.rooms.solvedPlaceholder);
    expect(solved.page!.items.map((i) => i.label)).toEqual(["solved"]);
    const ended = rooms.find((c) => c.label === Copy.command.rooms.ended)!;
    expect(ended.page!.items.map((i) => i.label)).toEqual(["ended"]);
  });

  it("draws no folder for an empty shelf", () => {
    const rooms = shown(
      shellCommands(input({ games: { phase: "ready", data: [game("a")] } })),
      "rooms",
    );
    expect(rooms.map((c) => c.label)).toEqual(["a"]);
  });

  it(`caps live rooms at ${LIVE_ROOMS_SHOWN}, the rest behind More rooms`, () => {
    const data = Array.from({ length: LIVE_ROOMS_SHOWN + 2 }, (_, i) =>
      game(`live-${i}`, {
        createdAt: `2026-12-${String(10 - i).padStart(2, "0")}T00:00:00Z`,
      }),
    );
    const rooms = shown(
      shellCommands(input({ games: { phase: "ready", data } })),
      "rooms",
    );
    expect(rooms).toHaveLength(LIVE_ROOMS_SHOWN + 1);
    const more = rooms.at(-1)!;
    expect(more.label).toBe(Copy.command.rooms.more);
    expect(more.page!.items.map((i) => i.label)).toEqual([
      `live-${LIVE_ROOMS_SHOWN}`,
      `live-${LIVE_ROOMS_SHOWN + 1}`,
    ]);
  });

  it("lets a search on the first page reach the rooms inside every folder", () => {
    const pages = shown(shellCommands(input()), "rooms").flatMap((c) =>
      c.page === undefined ? [] : [c.page],
    );
    expect(pages).not.toHaveLength(0);
    for (const page of pages) expect(page.searchable).toBe(true);
  });

  it("leaves out the room you are in, from the top and from every folder", () => {
    for (const active of ["live-new", "solved"]) {
      const rooms = shown(
        shellCommands(input({ routeKind: "game", activeGameId: active })),
        "rooms",
      );
      const labels = rooms.flatMap((c) => [
        c.label,
        ...(c.page?.items.map((i) => i.label) ?? []),
      ]);
      expect(labels).not.toContain(active);
    }
  });

  it("opens a room, at the top or in a folder, through the shell's navigation", () => {
    const room = vi.fn();
    const rooms = shown(
      shellCommands(input({ on: { ...input().on, room } })),
      "rooms",
    );
    rooms[0]!.run?.();
    expect(room).toHaveBeenCalledWith("live-new");
    rooms
      .find((c) => c.label === Copy.command.rooms.solved)!
      .page!.items[0]!.run();
    expect(room).toHaveBeenCalledWith("solved");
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

  it("offers the Studio only to an account that has it, and not from inside it", () => {
    const studio = (over: Partial<ShellCommandInput>) =>
      shown(shellCommands(input(over)), "navigate").find(
        (c) => c.id === "shell.studio",
      );
    expect(studio({})).toBeUndefined();
    expect(studio({ studio: true })?.label).toBe(Copy.command.nav.studio);
    expect(studio({ studio: true, routeKind: "studio" })).toBeUndefined();
  });

  it("over an open puzzle comes after the Studio's own, and leaves the list of keys to it", () => {
    const rows = shown(
      shellCommands(
        input({ studio: true, routeKind: "studio", overPuzzle: true }),
      ),
    );
    const ids = rows.map((c) => c.id);
    expect(ids).toContain("shell.home");
    expect(ids).toContain("shell.puzzles");
    expect(ids).toContain("shell.sidebar");
    expect(ids).not.toContain("shell.shortcuts");
    // The Studio's groups are numbered from 0, ten of them.
    for (const { group } of rows) expect(group.rank).toBeGreaterThan(50);
    const order = rows.map((c) => c.group.rank);
    expect(order[0]).toBeLessThan(order.at(-1)!);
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

  it("shows Settings with the catalog's own chord, ⌘⇧, or Ctrl+Shift+,", () => {
    const row = (mac: boolean) =>
      shellCommands(input({ mac })).find((c) => c.id === "shell.settings")!;
    expect(row(true).shortcut).toBe("⌘⇧,");
    expect(row(false).shortcut).toBe(
      Copy.command.shortcut.ctrl({ key: "Shift+," }),
    );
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
