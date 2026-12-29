// A finished game's command menu rows: Go to clue, the play button, and the clue list's Play again
// for the titles. A second path to controls the room already has, so each row is there exactly when
// its control works. Pure: EndgameCommands.tsx passes what each control offers now and the handler
// it calls, or null where there is none.
import { Copy } from "@crossy/copy/web";
import { PauseIcon, PlayIcon, ReloadIcon } from "@radix-ui/react-icons";
import { gameGroup } from "../commands/groups";
import { shortcutLabelFor } from "../commands/hotkey";
import type { Command } from "../commands/types";
import type { Clue } from "../domain/types";
import { goToClueCommand } from "../ui/boardCommands";
import { PLAY_LABEL } from "./controls";
import type { PlayOffer } from "./controls";

export interface EndgameCommandInput {
  /** The room's name, which heads the game's group. */
  heading: string;
  mac: boolean;
  /** Every clue, Across then Down. */
  clues: readonly Clue[];
  play: PlayOffer;
  /** The open word is up on a TV (wordFold.ts): the play button plays the room on, and Space does
   * not, so the row shows no key. */
  folded: boolean;
  onClue: (clue: Clue) => void;
  onPlay: () => void;
  /** Null where the titles cannot be played again. */
  onTitles: (() => void) | null;
}

export function endgameCommands(input: EndgameCommandInput): Command[] {
  const { heading, mac, folded, onTitles } = input;
  const group = gameGroup(heading);
  const G = Copy.command.game;
  const play = folded ? "play" : input.play;
  const pauses = play === "pause" || play === "pauseWord";
  return [
    goToClueCommand({
      scope: "endgame",
      heading,
      clues: input.clues,
      shown: true,
      onClue: input.onClue,
    }),
    {
      id: "endgame.play",
      label: PLAY_LABEL[play],
      keywords: G.playKeywords.split(" "),
      ...(folded ? {} : { shortcut: shortcutLabelFor("play", mac) }),
      icon: pauses ? <PauseIcon /> : <PlayIcon />,
      group,
      run: input.onPlay,
    },
    {
      id: "endgame.titles",
      label: G.titles,
      keywords: G.titlesKeywords.split(" "),
      icon: <ReloadIcon />,
      group,
      when: onTitles !== null,
      run: () => onTitles?.(),
    },
  ];
}
