// Where the shell's rail rests. In a room it rests collapsed to its icon strip whatever the stored
// preference, so the board keeps the room and the bar leads with back at every width; ⌘B or Show
// sidebar in the command menu opens it for a look (`peek`) without changing the stored choice.
// A puzzle open in the Studio is the same. Everywhere else the stored preference holds, expanded
// without one.
import type { Route } from "../nav";

export type SidebarPref = "expanded" | "collapsed";

/** A puzzle is open in the Studio. */
export const overPuzzle = (route: Route): boolean =>
  route.kind === "studio" && route.puzzleId !== undefined;

/** A grid has this page, so the rail rests as icons. */
export const railRests = (route: Route): boolean =>
  // A waiting room turns into a room where it stands, so its rail rests as a room's does.
  route.kind === "game" || route.kind === "slop-link" || overPuzzle(route);

export function railOpen(input: {
  route: Route;
  pref: SidebarPref | null;
  /** Where the rail rests: the person opened it since arriving. */
  peek: boolean;
}): boolean {
  if (railRests(input.route)) return input.peek;
  return input.pref !== null ? input.pref === "expanded" : true;
}
