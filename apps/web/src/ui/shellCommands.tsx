// The signed-in shell's command menu rows, present on every shell surface: the places the
// sidebar leads to (less the one you are on), your rooms from the sidebar's own read in the
// sidebar's order (live, then solved, then ended; less the room you are in), the sidebar
// toggle named for what it will do with its ⌘B, Show keyboard shortcuts with its ⌘/, and the
// three theme choices. Pure: the shell passes its state and the handlers its sidebar and account
// menu already call.
import { Copy } from "@crossy/copy/web";
import {
  FileTextIcon,
  GearIcon,
  GridIcon,
  HomeIcon,
  KeyboardIcon,
  LaptopIcon,
  MoonIcon,
  PlusIcon,
  SunIcon,
  ViewVerticalIcon,
} from "@radix-ui/react-icons";
import type { ReactNode } from "react";
import type { Route } from "../nav";
import type { Resource } from "./useResource";
import type { GameSummary } from "./homeData";
import {
  compactTime,
  gameTitle,
  partitionRooms,
  sortByActivity,
} from "./homeData";
import type { ThemePreference } from "./useTheme";
import { shortcutLabel } from "../commands/hotkey";
import { SHELL_CHORDS } from "../shortcuts/chords";
import {
  navigateGroup,
  preferencesGroup,
  roomsGroup,
} from "../commands/groups";
import type { Command } from "../commands/types";

function words(line: string): readonly string[] {
  return line.split(" ");
}

export interface ShellCommandInput {
  routeKind: Route["kind"];
  activeGameId: string | null;
  /** The recents read the sidebar renders (GET /games). */
  games: Resource<GameSummary[]>;
  now: Date;
  sidebarOpen: boolean;
  mac: boolean;
  theme: ThemePreference;
  on: {
    home: () => void;
    puzzles: () => void;
    newGame: () => void;
    settings: () => void;
    room: (gameId: string) => void;
    toggleSidebar: () => void;
    theme: (preference: ThemePreference) => void;
    /** Opens the keyboard shortcuts dialog. */
    shortcuts: () => void;
  };
}

export function shellCommands(input: ShellCommandInput): Command[] {
  const { on, routeKind } = input;
  const places: Command[] = [
    {
      id: "shell.newGame",
      label: Copy.command.nav.newGame,
      keywords: words(Copy.command.nav.newGameKeywords),
      icon: <PlusIcon />,
      group: navigateGroup,
      when: routeKind !== "create",
      run: on.newGame,
    },
    {
      id: "shell.puzzles",
      label: Copy.command.nav.puzzles,
      keywords: words(Copy.command.nav.puzzlesKeywords),
      icon: <FileTextIcon />,
      group: navigateGroup,
      when: routeKind !== "puzzles",
      run: on.puzzles,
    },
    {
      id: "shell.home",
      label: Copy.command.nav.home,
      keywords: words(Copy.command.nav.homeKeywords),
      icon: <HomeIcon />,
      group: navigateGroup,
      when: routeKind !== "home",
      run: on.home,
    },
    {
      id: "shell.settings",
      label: Copy.command.nav.settings,
      keywords: words(Copy.command.nav.settingsKeywords),
      icon: <GearIcon />,
      group: navigateGroup,
      when: routeKind !== "settings",
      run: on.settings,
    },
  ];

  const rooms: Command[] = [];
  if (input.games.phase === "ready") {
    const { live, solved, ended } = partitionRooms(
      sortByActivity(input.games.data),
    );
    for (const [shelf, games] of [
      [null, live],
      [Copy.rooms.section.solved, solved],
      [Copy.rooms.section.ended, ended],
    ] as const) {
      for (const g of games) {
        if (g.gameId === input.activeGameId) continue;
        rooms.push({
          id: `shell.room.${g.gameId}`,
          label: gameTitle(g),
          keywords: [
            ...words(Copy.command.nav.roomKeywords),
            ...(shelf === null ? [] : [shelf]),
          ],
          hint: compactTime(g.createdAt, input.now),
          icon: <GridIcon />,
          group: roomsGroup,
          run: () => on.room(g.gameId),
        });
      }
    }
  }

  const themes: [ThemePreference, string, ReactNode][] = [
    ["light", Copy.command.theme.light, <SunIcon key="light" />],
    ["dark", Copy.command.theme.dark, <MoonIcon key="dark" />],
    ["system", Copy.command.theme.system, <LaptopIcon key="system" />],
  ];
  const preferences: Command[] = [
    {
      id: "shell.sidebar",
      label: input.sidebarOpen
        ? Copy.command.sidebar.hide
        : Copy.command.sidebar.show,
      keywords: words(Copy.command.sidebar.keywords),
      shortcut: shortcutLabel(SHELL_CHORDS.sidebar, input.mac),
      icon: <ViewVerticalIcon />,
      group: preferencesGroup,
      run: on.toggleSidebar,
    },
    {
      id: "shell.shortcuts",
      label: Copy.keyboard.shortcut.shortcuts,
      keywords: words(Copy.keyboard.commandKeywords),
      shortcut: shortcutLabel(SHELL_CHORDS.shortcuts, input.mac),
      icon: <KeyboardIcon />,
      group: preferencesGroup,
      run: on.shortcuts,
    },
    ...themes.map(([preference, label, icon]): Command => ({
      id: `shell.theme.${preference}`,
      label,
      keywords: words(Copy.command.theme.keywords),
      icon,
      checked: input.theme === preference,
      group: preferencesGroup,
      run: () => on.theme(preference),
    })),
  ];

  return [...places, ...rooms, ...preferences];
}
