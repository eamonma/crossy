// What a room says of a lost connection that is coming back: `resyncing` (a gap) and `reconnecting` (a backoff after a
// drop). The honest first connect is `connecting`, which the dimmed board says.
import {
  RECONNECT_OVERLAY_GRACE_MS,
  useDelayedFlag,
} from "../hooks/useDelayedFlag";
import type { SyncState } from "../store/gameStore";
import { connectionLine } from "./roomLines";
import { TrayCard } from "./TrayCard";

/** It waits out the grace window, so a routine proxy cycle stays silent. */
export const useConnectionLost = (sync: SyncState): boolean =>
  useDelayedFlag(
    sync === "resyncing" || sync === "reconnecting",
    RECONNECT_OVERLAY_GRACE_MS,
  );

interface Lost {
  /** The words follow it. */
  readonly sync: SyncState;
}

/** In the reactions' place, since nobody can send one meanwhile. */
export function LostOnTray({ sync }: Lost) {
  return (
    <TrayCard
      data-part="connection"
      aria-live="polite"
      className="flare-line max-w-xl justify-center px-3 font-medium text-text-muted"
    >
      {connectionLine(sync)}
    </TrayCard>
  );
}

/** Over a finished room, whose clue nobody is solving. */
export function LostPill({ sync }: Lost) {
  return (
    <div
      data-part="connection"
      aria-live="polite"
      className="pointer-events-none absolute inset-x-0 top-12 z-(--z-toast) flex justify-center"
    >
      <span className="inline-block rounded-full border border-border bg-panel px-3 py-0.5 text-caption font-semibold text-text-muted shadow-md">
        {connectionLine(sync)}
      </span>
    </div>
  );
}
