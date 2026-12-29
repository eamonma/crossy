// The signed-in shell's command menu rows, present on every shell surface: the places the
// sidebar leads to (less the one you are on), Settings among them with its ⌘⇧,; your crews in one
// folder (less the one you are on), from the sidebar's own read; your rooms from
// the sidebar's own read in the sidebar's order (less the room you are in: the first few live
// rooms, the rest behind More rooms, and the solved and ended rooms each in one folder, every
// page searchable from the first); the sidebar toggle named for what it will do with its ⌘B, Show
// keyboard shortcuts with its ⌘/, and the three theme choices. Pure: the shell passes its state
// and the handlers its sidebar and account menu already call.
import { Copy } from "@crossy/copy/web";
import {
  GearIcon,
  GridIcon,
  HomeIcon,
  KeyboardIcon,
  LaptopIcon,
  MoonIcon,
  PersonIcon,
  SunIcon,
  ViewVerticalIcon,
} from "@radix-ui/react-icons";
import { SquareIcon } from "./SquareIcon";
import type { ReactNode } from "react";
import type { Crew } from "@crossy/protocol";
import { CrewGlyph } from "../crews/CrewGlyph";
import { crewName } from "../crews/words";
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
import type { Command, PageItem } from "../commands/types";

/**
 * How many live rooms the menu lists on its first page; the rest wait behind More rooms. Five
 * covers the rooms a person is actively in at once, and keeps the rooms group, the menu's last,
 * to at most eight rows with its three folder rows.
 */
export const LIVE_ROOMS_SHOWN = 5;

function words(line: string): readonly string[] {
  return line.split(" ");
}

export interface ShellCommandInput {
  routeKind: Route["kind"];
  /** The account has the Studio. */
  studio: boolean;
  /** The account has Slop. */
  slop: boolean;
  /** The crews the sidebar reads, and who reads them. Null for an account without crews. */
  crews: { you: string; all: Resource<readonly Crew[]> } | null;
  /** The crew whose page is open. */
  activeCrewId: string | null;
  /** A puzzle is open in the Studio, whose own commands list first and have the list of keys. */
  overPuzzle: boolean;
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
    studio: () => void;
    slop: () => void;
    crew: (crewId: string) => void;
    allCrews: () => void;
    room: (gameId: string) => void;
    toggleSidebar: () => void;
    theme: (preference: ThemePreference) => void;
    /** Opens the keyboard shortcuts dialog. */
    shortcuts: () => void;
  };
}

/** The Studio numbers its groups from 0. Past them all, the shell's keep their own order. */
const AFTER_THE_STUDIO = 100;
const afterTheStudio = (command: Command): Command => ({
  ...command,
  group: { ...command.group, rank: command.group.rank + AFTER_THE_STUDIO },
});

/** Your crews behind one row, whose page ends with the way to the page of them all. */
function crewCommands(input: ShellCommandInput): Command[] {
  const { crews, activeCrewId, on } = input;
  if (crews === null || crews.all.phase !== "ready") return [];
  if (crews.all.data.length === 0) return [];
  const others = crews.all.data.filter((c) => c.crewId !== activeCrewId);
  const items: PageItem[] = others.map((crew) => ({
    id: `shell.crew.${crew.crewId}`,
    label: crewName(crew, crews.you),
    keywords: words(Copy.command.crews.rowKeywords),
    icon: <CrewGlyph people={crew.people} you={crews.you} />,
    run: () => on.crew(crew.crewId),
  }));
  const onAllCrews = input.routeKind === "crews" && activeCrewId === null;
  if (!onAllCrews)
    items.push({
      id: "shell.crews.all",
      label: Copy.crews.all,
      icon: <PersonIcon />,
      run: on.allCrews,
    });
  return [
    {
      id: "shell.crews",
      label: Copy.command.crews.goTo,
      keywords: words(Copy.command.crews.keywords),
      ...(others.length > 0 && { hint: String(others.length) }),
      icon: <PersonIcon />,
      group: navigateGroup,
      page: {
        id: "shell.crews",
        placeholder: Copy.command.crews.placeholder,
        searchable: true,
        items,
      },
    },
  ];
}

export function shellCommands(input: ShellCommandInput): Command[] {
  const { on, routeKind } = input;
  const places: Command[] = [
    {
      id: "shell.newGame",
      label: Copy.command.nav.newGame,
      keywords: words(Copy.command.nav.newGameKeywords),
      icon: <SquareIcon name="new" />,
      group: navigateGroup,
      when: routeKind !== "create",
      run: on.newGame,
    },
    {
      id: "shell.puzzles",
      label: Copy.command.nav.puzzles,
      keywords: words(Copy.command.nav.puzzlesKeywords),
      icon: <SquareIcon name="puzzles" />,
      group: navigateGroup,
      when: routeKind !== "puzzles",
      run: on.puzzles,
    },
    {
      id: "shell.slop",
      label: Copy.command.nav.slop,
      keywords: words(Copy.command.nav.slopKeywords),
      icon: <SquareIcon name="slop" />,
      group: navigateGroup,
      when: input.slop && routeKind !== "slop",
      run: on.slop,
    },
    {
      id: "shell.studio",
      label: Copy.command.nav.studio,
      keywords: words(Copy.command.nav.studioKeywords),
      icon: <SquareIcon name="studio" />,
      group: navigateGroup,
      when: input.studio && routeKind !== "studio",
      run: on.studio,
    },
    ...crewCommands(input),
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
      shortcut: shortcutLabel(SHELL_CHORDS.settings, input.mac),
      icon: <GearIcon />,
      group: navigateGroup,
      when: routeKind !== "settings",
      run: on.settings,
    },
  ];

  const rooms: Command[] = [];
  if (input.games.phase === "ready") {
    const { live, solved, ended } = partitionRooms(
      sortByActivity(input.games.data).filter(
        (g) => g.gameId !== input.activeGameId,
      ),
    );
    const row = (g: GameSummary, shelf: string | null): PageItem => ({
      id: `shell.room.${g.gameId}`,
      label: gameTitle(g),
      keywords: [
        ...words(Copy.command.nav.roomKeywords),
        ...(shelf === null ? [] : [shelf]),
      ],
      hint: compactTime(g.createdAt, input.now),
      icon: <GridIcon />,
      run: () => on.room(g.gameId),
    });
    for (const g of live.slice(0, LIVE_ROOMS_SHOWN))
      rooms.push({ ...row(g, null), group: roomsGroup });

    // A folder is one row that opens a page of its rooms; an empty shelf draws none.
    const folder = (
      id: string,
      copy: { label: string; placeholder: string; keywords: string },
      games: readonly GameSummary[],
      shelf: string | null,
    ): void => {
      if (games.length === 0) return;
      rooms.push({
        id: `shell.rooms.${id}`,
        label: copy.label,
        keywords: copy.keywords === "" ? [] : words(copy.keywords),
        hint: String(games.length),
        icon: <GridIcon />,
        group: roomsGroup,
        page: {
          id: `shell.rooms.${id}`,
          placeholder: copy.placeholder,
          searchable: true,
          items: games.map((g) => row(g, shelf)),
        },
      });
    };
    folder(
      "more",
      {
        label: Copy.command.rooms.more,
        placeholder: Copy.command.rooms.morePlaceholder,
        keywords: "",
      },
      live.slice(LIVE_ROOMS_SHOWN),
      null,
    );
    folder(
      "solved",
      {
        label: Copy.command.rooms.solved,
        placeholder: Copy.command.rooms.solvedPlaceholder,
        keywords: Copy.command.rooms.solvedKeywords,
      },
      solved,
      Copy.rooms.section.solved,
    );
    folder(
      "ended",
      {
        label: Copy.command.rooms.ended,
        placeholder: Copy.command.rooms.endedPlaceholder,
        keywords: Copy.command.rooms.endedKeywords,
      },
      ended,
      Copy.rooms.section.ended,
    );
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
      when: !input.overPuzzle,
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

  const all = [...places, ...rooms, ...preferences];
  return input.overPuzzle ? all.map(afterTheStudio) : all;
}
