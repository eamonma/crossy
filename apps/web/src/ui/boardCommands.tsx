// The board's moves as command menu rows: Go to clue (a page of every clue, searched by
// reference or by words, clueQuery.ts) and Go to a person (a page of the teammates the
// roster's Go to can reach, canJump). Pure: the room passes its clues, its roster and the
// handlers its clue lists and roster already call.
import { Copy } from "@crossy/copy/web";
import { MagnifyingGlassIcon, PersonIcon } from "@radix-ui/react-icons";
import type { Clue } from "../domain/types";
import { gameGroup } from "../commands/groups";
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

export function boardCommands(input: BoardCommandInput): Command[] {
  const group = gameGroup(input.heading);
  const clues = [...input.across, ...input.down];
  const byId = new Map(clues.map((c) => [clueId(c), c]));
  const filter: CommandFilter = (value, search) => {
    const clue = byId.get(value);
    return clue !== undefined && matchClue(clue, search, WORDS) ? 1 : 0;
  };
  const people = input.solvers.filter((s) => !s.self && canJump(s));

  return [
    {
      id: "board.goToClue",
      label: Copy.command.game.goToClue,
      keywords: words(Copy.command.game.goToClueKeywords),
      icon: <MagnifyingGlassIcon />,
      group,
      when: input.boardShown && clues.length > 0,
      page: {
        id: "board.clues",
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
    },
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
