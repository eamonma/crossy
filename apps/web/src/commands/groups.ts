// The menu's groups, in the order it lists them: the game you are in, then where you can go,
// then display preferences, then your rooms. Rooms come last: the menu is for doing things, and
// the sidebar already lists every room.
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

export const preferencesGroup: CommandGroup = {
  id: "preferences",
  heading: Copy.command.group.preferences,
  rank: 2,
};

export const roomsGroup: CommandGroup = {
  id: "rooms",
  heading: Copy.command.group.rooms,
  rank: 3,
};
