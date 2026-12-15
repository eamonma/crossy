// The menu's groups, in the order it lists them: the game you are in, then where you can go,
// then your rooms, then display preferences.
import { Copy } from "@crossy/copy/web";
import type { CommandGroup } from "./types";

/** The game's own group, headed by the room's name, listed first. */
export function gameGroup(heading: string): CommandGroup {
  return { id: "game", heading, rank: 0 };
}

export const navigateGroup: CommandGroup = {
  id: "navigate",
  heading: Copy.command.group.navigate,
  rank: 1,
};

export const roomsGroup: CommandGroup = {
  id: "rooms",
  heading: Copy.command.group.rooms,
  rank: 2,
};

export const preferencesGroup: CommandGroup = {
  id: "preferences",
  heading: Copy.command.group.preferences,
  rank: 3,
};
