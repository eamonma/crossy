// What a room says of a lost connection that is coming back: `resyncing` (a gap) and `reconnecting` (a backoff after a
// drop). The honest first connect is `connecting`, which the dimmed board says. It waits out the grace window, so a
// routine proxy cycle stays silent, and then its words follow the live state.
import {
  RECONNECT_OVERLAY_GRACE_MS,
  useDelayedFlag,
} from "../hooks/useDelayedFlag";
import type { SyncState } from "../store/gameStore";
import { cn } from "@/lib/utils";
import { connectionLine } from "./roomLines";

export function ConnectionPill({
  sync,
  className,
}: {
  sync: SyncState;
  /** Where its row stands. */
  className: string;
}) {
  const shown = useDelayedFlag(
    sync === "resyncing" || sync === "reconnecting",
    RECONNECT_OVERLAY_GRACE_MS,
  );
  if (!shown) return null;
  return (
    <div
      data-part="connection"
      aria-live="polite"
      className={cn(
        "pointer-events-none absolute inset-x-0 flex justify-center",
        className,
      )}
    >
      <span className="inline-block rounded-full border border-border bg-panel px-3 py-0.5 text-caption font-semibold text-text-muted shadow-md">
        {connectionLine(sync)}
      </span>
    </div>
  );
}
