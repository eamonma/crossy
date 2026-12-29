// The solving moves as command menu rows: pencil, a rebus, calling the room and asking somebody
// about the clue. A second path to controls the board already has, so each row is there exactly
// when its control works, and its key is the shortcut catalog's. Pure: the room passes what each
// control offers now and the handler that control calls, or null where there is none.
import { Copy } from "@crossy/copy/web";
import {
  ChatBubbleIcon,
  EyeOpenIcon,
  InputIcon,
  Pencil1Icon,
} from "@radix-ui/react-icons";
import { gameGroup } from "../commands/groups";
import { shortcutLabelFor } from "../commands/hotkey";
import type { Command } from "../commands/types";

export interface SolveCommandInput {
  /** The room's name, which heads the game's group. */
  heading: string;
  mac: boolean;
  /** The toolbar's pencil, or null where it has none. */
  pencil: { readonly on: boolean; readonly onToggle: () => void } | null;
  /** Null where the Rebus key would not open an entry. */
  onRebus: (() => void) | null;
  /** Null for somebody who may not call the room. */
  call: { readonly resting: boolean; readonly onCall: () => void } | null;
  /** Null where there is nobody to ask, or no asking. */
  onAsk: (() => void) | null;
}

function words(line: string): readonly string[] {
  return line.split(" ");
}

export function solveCommands(input: SolveCommandInput): Command[] {
  const { mac, pencil, onRebus, call, onAsk } = input;
  const group = gameGroup(input.heading);
  const G = Copy.command.game;
  return [
    {
      id: "solve.pencil",
      label: pencil?.on === true ? G.pencilOff : G.pencilOn,
      keywords: words(G.pencilKeywords),
      shortcut: shortcutLabelFor("pencil", mac),
      icon: <Pencil1Icon />,
      group,
      when: pencil !== null,
      run: () => pencil?.onToggle(),
    },
    {
      id: "solve.rebus",
      label: G.rebus,
      keywords: words(G.rebusKeywords),
      shortcut: shortcutLabelFor("rebus", mac),
      icon: <InputIcon />,
      group,
      when: onRebus !== null,
      run: () => onRebus?.(),
    },
    {
      id: "solve.call",
      label: Copy.room.flare.button,
      keywords: words(G.callKeywords),
      shortcut: shortcutLabelFor("callRoom", mac),
      icon: <EyeOpenIcon />,
      group,
      when: call !== null,
      disabled: call?.resting === true,
      ...(call?.resting === true ? { hint: Copy.room.flare.resting } : {}),
      run: () => call?.onCall(),
    },
    {
      id: "solve.ask",
      label: Copy.asking.menu.shortcut,
      keywords: words(G.askKeywords),
      shortcut: shortcutLabelFor("askAbout", mac),
      icon: <ChatBubbleIcon />,
      group,
      when: onAsk !== null,
      run: () => onAsk?.(),
    },
  ];
}
