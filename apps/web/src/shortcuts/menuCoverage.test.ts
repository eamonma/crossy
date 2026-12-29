// Every shortcut is in the command menu, or says here why it is not. A shortcut added to the catalog
// fails until it does one or the other; so does an entry whose shortcut has gone, and a command id
// no builder makes. A row in the menu also has to show the key it stands in for.
import { describe, expect, it } from "vitest";
import type { Command } from "../commands/types";
import { shortcutLabelFor } from "../commands/hotkey";
import { createRoomShareLink } from "../share/solvedShare";
import { USUAL } from "../solveLayout/layoutStore";
import { endgameCommands } from "../endgame/commandRows";
import { boardCommands, layoutCommands } from "../ui/boardCommands";
import { roomCommands } from "../ui/roomCommands";
import { shellCommands } from "../ui/shellCommands";
import { solveCommands } from "../ui/solveCommands";
import { SHORTCUTS } from "./catalog";

/** The commands a shortcut has in the menu, more than one where a row's id says what it will do; or
 *  why it has none. */
type Entry = { readonly commands: readonly string[] } | { readonly no: string };

const BY_KEY =
  "Typing and moving on the board: one press, faster than opening a menu.";
const IN_ENTRY =
  "Works only inside an open rebus entry, which has the keyboard.";
const REACTION =
  "A reaction is sent in the moment: one press, faster than opening a menu.";
const IN_PLAYBACK =
  "Moving through a finished game: one press, faster than opening a menu.";

const ENTRIES: Readonly<Record<string, Entry>> = {
  commandMenu: { no: "It opens the menu itself." },
  sidebar: { commands: ["shell.sidebar"] },
  shortcuts: { commands: ["shell.shortcuts"] },
  settings: { commands: ["shell.settings"] },

  type: { no: BY_KEY },
  arrows: { no: BY_KEY },
  nextClue: { no: BY_KEY },
  previousClue: { no: BY_KEY },
  backspace: { no: BY_KEY },
  space: { no: BY_KEY },
  pencil: { commands: ["solve.pencil"] },
  pencilOnce: { no: BY_KEY },
  rebus: { commands: ["solve.rebus"] },
  rebusDone: { no: IN_ENTRY },
  hideClues: { commands: ["board.clues.hidden", "board.clues.shown"] },
  stepBack: { no: "The menu has no command for stepping back." },

  react: { no: REACTION },
  callRoom: { commands: ["solve.call"] },
  askAbout: { commands: ["solve.ask"] },

  play: { commands: ["endgame.play"] },
  moment: { no: IN_PLAYBACK },
  square: { no: IN_PLAYBACK },
  row: { no: IN_PLAYBACK },
  openWord: { no: IN_PLAYBACK },
  close: { no: IN_PLAYBACK },
  speed: { no: IN_PLAYBACK },
  boost: { no: IN_PLAYBACK },
};

const nothing = (): void => {};

/** Everything the shell, a room being solved and a finished one put in the menu. */
function everyCommand(mac: boolean): Command[] {
  const heading = "Sunday";
  return [
    ...shellCommands({
      routeKind: "game",
      studio: true,
      slop: true,
      crews: null,
      activeCrewId: null,
      overPuzzle: false,
      activeGameId: null,
      games: { phase: "ready", data: [] },
      now: new Date(0),
      sidebarOpen: true,
      mac,
      theme: "system",
      on: {
        home: nothing,
        puzzles: nothing,
        newGame: nothing,
        settings: nothing,
        studio: nothing,
        slop: nothing,
        crew: nothing,
        allCrews: nothing,
        room: nothing,
        toggleSidebar: nothing,
        theme: nothing,
        shortcuts: nothing,
      },
    }),
    ...boardCommands({
      heading,
      across: [{ number: 1, direction: "across", cells: [0, 1] }],
      down: [],
      solvers: [],
      boardShown: true,
      onClue: nothing,
      onPerson: nothing,
    }),
    ...solveCommands({
      heading,
      mac,
      pencil: { on: false, onToggle: nothing },
      onRebus: nothing,
      call: { resting: false, onCall: nothing },
      onAsk: nothing,
    }),
    ...endgameCommands({
      heading,
      mac,
      clues: [{ number: 1, direction: "across", cells: [0, 1] }],
      play: "play",
      folded: false,
      onClue: nothing,
      onPlay: nothing,
      onTitles: nothing,
    }),
    ...[false, true].flatMap((hidden) =>
      layoutCommands({
        heading,
        mac,
        kept: { ...USUAL, hidden },
        set: nothing,
      }),
    ),
    ...roomCommands({
      heading,
      actions: {
        status: "ongoing",
        spectator: false,
        sync: "live",
        emptyCount: 0,
        solo: true,
        voteOpen: false,
      },
      hostHere: true,
      canEnd: true,
      link: createRoomShareLink("https://crossy.ing/ABCDEFGH", undefined),
      inviteCode: "ABCDEFGH",
      canSystemShare: true,
      on: {
        confirmCheck: nothing,
        proposeCheck: nothing,
        endGame: nothing,
        copy: nothing,
        share: nothing,
        party: nothing,
      },
    }),
  ].filter((c) => c.when !== false);
}

/** What is wrong between the shortcuts, the entries and the commands there are. */
function gaps(
  shortcuts: readonly string[],
  entries: Readonly<Record<string, Entry>>,
  commands: ReadonlySet<string>,
): string[] {
  const out: string[] = [];
  for (const id of shortcuts)
    if (!Object.hasOwn(entries, id))
      out.push(`${id}: give it a command, or a reason for having none`);
  for (const [id, entry] of Object.entries(entries)) {
    if (!shortcuts.includes(id)) out.push(`${id}: no such shortcut`);
    if ("no" in entry) {
      if (entry.no.trim() === "") out.push(`${id}: the reason is empty`);
      continue;
    }
    if (entry.commands.length === 0) out.push(`${id}: names no command`);
    for (const command of entry.commands)
      if (!commands.has(command)) out.push(`${id}: nothing makes ${command}`);
  }
  return out;
}

describe("the command menu against the shortcut catalog", () => {
  it("has a command for every shortcut, or a reason for having none", () => {
    expect(
      gaps(
        SHORTCUTS.map((s) => s.id),
        ENTRIES,
        new Set(everyCommand(true).map((c) => c.id)),
      ),
    ).toEqual([]);
  });

  it("gives every command an id of its own, a room being solved and a finished one together", () => {
    const ids = everyCommand(true).flatMap((c) =>
      c.page === undefined ? [c.id] : [c.id, c.page.id],
    );
    const twice = ids.filter((id, i) => ids.indexOf(id) !== i);
    // The layout rows are built twice above, shown and hidden.
    expect(twice.filter((id) => !id.startsWith("board.clues."))).toEqual([]);
  });

  it("shows the shortcut's own key on its row, on a Mac and off one", () => {
    for (const mac of [true, false]) {
      const commands = everyCommand(mac);
      for (const [id, entry] of Object.entries(ENTRIES)) {
        if ("no" in entry) continue;
        for (const command of entry.commands)
          expect(
            commands.find((c) => c.id === command)?.shortcut,
            `${command} on ${mac ? "a Mac" : "Windows"}`,
          ).toBe(shortcutLabelFor(id, mac));
      }
    }
  });

  it("catches a new shortcut, a stale entry, a command nobody makes and an empty reason", () => {
    const made = new Set(["a.b"]);
    expect(gaps(["x"], { x: { commands: ["a.b"] } }, made)).toEqual([]);
    expect(gaps(["x"], {}, made)).toHaveLength(1);
    expect(gaps([], { x: { no: "Why." } }, made)).toHaveLength(1);
    expect(gaps(["x"], { x: { commands: ["a.c"] } }, made)).toHaveLength(1);
    expect(gaps(["x"], { x: { commands: [] } }, made)).toHaveLength(1);
    expect(gaps(["x"], { x: { no: " " } }, made)).toHaveLength(1);
  });
});
