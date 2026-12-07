// The room chrome's code-keyed lines, kept pure so LiveApp, PartyView and GameToolbar only place
// what they read (copy/room.yaml, copy/common.yaml). The map from state to key is code; the words
// are the catalog's.
import { Copy } from "@crossy/copy/web";
import type { SyncState } from "../store/gameStore";

/** The room's title: its name, else the lobby card's untitled form by width and height. */
export function roomTitle(
  name: string | null,
  cols: number,
  rows: number,
): string {
  return name ?? Copy.common.untitledRoom({ cols, rows });
}

/** The connection pill's line. The pill shows only for a lost-then-recovering connection; a gap
 * being refetched reads as catching up, anything else as reconnecting. */
export function connectionLine(sync: SyncState): string {
  return sync === "resyncing"
    ? Copy.room.connection.catchingUp
    : Copy.room.connection.reconnecting;
}

/** The folded solving-now line: the solvers, and the watchers once anyone watches. */
export function presenceSummary(solving: number, watching: number): string {
  const solvers = Copy.room.presence.solving({ count: solving });
  if (watching === 0) return solvers;
  return Copy.room.presence.summary({
    solving: solvers,
    watching: Copy.room.presence.watching({ count: watching }),
  });
}

/** The watching line under who is solving now: one watcher by name, more by count. */
export function watchingLine(watching: readonly string[]): string | null {
  if (watching.length === 0) return null;
  return watching.length === 1
    ? Copy.room.presence.watchingOne({ name: watching[0]! })
    : Copy.room.presence.watching({ count: watching.length });
}

/** The remove confirmation's title. A blank or unknown name reads room.unnamedPerson, so the line
 * never says "Remove  from the room?". */
export function removeTitle(name: string | undefined): string {
  const named = name !== undefined && name.trim() !== "";
  return Copy.room.roster.remove.title({
    name: named ? name : Copy.room.unnamedPerson,
  });
}
