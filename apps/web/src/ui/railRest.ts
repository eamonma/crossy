// Where the shell's rail rests. In a room it rests collapsed to its icon strip whatever the stored
// preference, so the board keeps the room and the bar leads with back at every width; ⌘B or Show
// sidebar in the command menu opens it for a look (`peek`) without changing the stored choice.
// Everywhere else the stored preference holds, expanded without one.
import type { Route } from "../nav";

export type SidebarPref = "expanded" | "collapsed";

export function railOpen(input: {
  routeKind: Route["kind"];
  pref: SidebarPref | null;
  /** In a room: the person opened the rail since arriving. */
  peek: boolean;
}): boolean {
  if (input.routeKind === "game") return input.peek;
  return input.pref !== null ? input.pref === "expanded" : true;
}
