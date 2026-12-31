// The board's moves as command menu rows: Go to clue (a page of every clue, searched by
// reference or by words, clueQuery.ts) and Go to a person (a page of the teammates the
// roster's Go to can reach, canJump). Pure: the room passes its clues, its roster and the
// handlers its clue lists and roster already call.
import { Copy } from "@crossy/copy/web";
import {
  ColumnsIcon,
  MagnifyingGlassIcon,
  PersonIcon,
} from "@radix-ui/react-icons";
import type { Clue } from "../domain/types";
import { gameGroup } from "../commands/groups";
import { shortcutLabelFor } from "../commands/hotkey";
import { placesOf } from "../solveLayout/layout";
import type { Kept } from "../solveLayout/layoutStore";
import type { Command, CommandFilter } from "../commands/types";
import { clueWords, matchClue } from "./clueQuery";
import { canJump } from "./roster";
import type { SolverEntry } from "./roster";

const WORDS = clueWords();

function words(line: string): readonly string[] {
  return line.split(" ");
}

function clueId(clue: Clue): string {
  return `${clue.direction}-${clue.number}`;
}

export interface BoardCommandInput {
  /** The room's name, which heads the game's group. */
  heading: string;
  across: readonly Clue[];
  down: readonly Clue[];
  /** The roster's solvers (roster.ts); only teammates with a live cursor are offered. */
  solvers: readonly SolverEntry[];
  /** The interactive board is on screen, so a jump has somewhere to land. */
  boardShown: boolean;
  onClue: (clue: Clue) => void;
  onPerson: (entry: SolverEntry) => void;
}

/** The solve page's arrangements as command menu rows (solveLayout/layoutStore.ts): every place but
 * the one the clues are in, and the one row that hides them or brings them back. */
export function layoutCommands(input: {
  heading: string;
  mac: boolean;
  /** This window's choice, or null where there is none to make: a phone, a finished room. */
  kept: Kept | null;
  /** The on-screen keys stand, so a side is all there is to choose. */
  keys?: boolean;
  set: (part: Partial<Kept>) => void;
}): Command[] {
  const { kept, set } = input;
  if (kept === null) return [];
  const group = gameGroup(input.heading);
  const row = (place: string, run: () => void): Command => ({
    id: `board.clues.${place}`,
    label: Copy.solve.layout.command({ place }),
    keywords: words(Copy.solve.layout.commandKeywords),
    icon: <ColumnsIcon />,
    group,
    run,
  });
  return [
    {
      ...row(kept.hidden ? "shown" : "hidden", () =>
        set({ hidden: !kept.hidden }),
      ),
      shortcut: shortcutLabelFor("hideClues", input.mac),
    },
    ...[null, ...placesOf(input.keys === true)]
      .filter((place) => kept.hidden || place !== kept.place)
      .map((place) =>
        row(place ?? "auto", () => set({ place, hidden: false, board: null })),
      ),
  ];
}

/** Go to clue: the row, and its page of every clue. A room being solved has it (the cursor goes there)
 * and so does a finished one (the word opens), each under ids of its own. */
export function goToClueCommand(input: {
  scope: "board" | "endgame";
  heading: string;
  /** Every clue, Across then Down. */
  clues: readonly Clue[];
  /** There is somewhere for a chosen clue to go. */
  shown: boolean;
  onClue: (clue: Clue) => void;
}): Command {
  const { scope, clues } = input;
  const byId = new Map(clues.map((c) => [clueId(c), c]));
  const filter: CommandFilter = (value, search) => {
    const clue = byId.get(value);
    return clue !== undefined && matchClue(clue, search, WORDS) ? 1 : 0;
  };
  return {
    id: `${scope}.goToClue`,
    label: Copy.command.game.goToClue,
    keywords: words(Copy.command.game.goToClueKeywords),
    icon: <MagnifyingGlassIcon />,
    group: gameGroup(input.heading),
    when: input.shown && clues.length > 0,
    page: {
      id: `${scope}.clues`,
      placeholder: Copy.command.game.cluePlaceholder,
      filter,
      items: clues.map((clue) => ({
        id: clueId(clue),
        tag: Copy.solve.clueTag({
          number: clue.number,
          direction: clue.direction,
        }),
        label:
          clue.text ??
          Copy.solve.clueName({
            number: clue.number,
            direction: clue.direction,
          }),
        run: () => input.onClue(clue),
      })),
    },
  };
}

export function boardCommands(input: BoardCommandInput): Command[] {
  const group = gameGroup(input.heading);
  const people = input.solvers.filter((s) => !s.self && canJump(s));

  return [
    goToClueCommand({
      scope: "board",
      heading: input.heading,
      clues: [...input.across, ...input.down],
      shown: input.boardShown,
      onClue: input.onClue,
    }),
    {
      id: "board.goToPerson",
      label: Copy.command.game.goToPerson,
      keywords: words(Copy.command.game.goToPersonKeywords),
      icon: <PersonIcon />,
      group,
      when: input.boardShown && people.length > 0,
      page: {
        id: "board.people",
        placeholder: Copy.command.game.personPlaceholder,
        items: people.map((entry) => ({
          id: entry.userId,
          label: entry.name,
          ...(entry.clue === null
            ? {}
            : {
                hint: Copy.solve.clueTag({
                  number: entry.clue.number,
                  direction: entry.clue.direction,
                }),
              }),
          run: () => input.onPerson(entry),
        })),
      },
    },
  ];
}
