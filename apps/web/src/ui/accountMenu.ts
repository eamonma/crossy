// What the shell's account menu offers, by route. In a room the rail's avatar opens this menu, so
// it is part of the room's chrome, and the room's chrome carries no theme toggle (owner ruling,
// 2026-12-16): the theme lives in Settings and in the command menu's Light, Dark and System rows.
// Everywhere else the menu keeps its quick toggle.
import type { Route } from "../nav";

export type AccountMenuEntry = "settings" | "theme" | "signOut";

export function accountMenuEntries(
  routeKind: Route["kind"],
): readonly AccountMenuEntry[] {
  return routeKind === "game"
    ? ["settings", "signOut"]
    : ["settings", "theme", "signOut"];
}
