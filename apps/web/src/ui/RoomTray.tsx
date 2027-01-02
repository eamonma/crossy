// The reactions' row under the board, and what lies over it for a while: a call to the room, a vote to check, somebody
// asking about a clue, a lost connection. None of them is in the flow, so nothing moves for them, and here they are
// over no clue (design/solve/ASKING.md A27). Which of them has the row is ui/roomPlaces.ts's to say.
import type { ReactNode } from "react";
import { TRAY_ROW } from "../reactions/ReactionTray";
import type { SyncState } from "../store/gameStore";
import { cn } from "@/lib/utils";
import { ConnectionPill } from "./ConnectionPill";

export function RoomTray({
  children,
  line,
  covered,
  small,
  sync,
}: {
  /** The reactions. */
  children: ReactNode;
  /** What lies over them, or null. */
  line: ReactNode;
  /** They are out of sight and reach under the line, until it begins to go. */
  covered: boolean;
  /** What stands beside them once its line is done. */
  small: ReactNode;
  sync: SyncState;
}) {
  return (
    <div data-place="tray" className={cn(TRAY_ROW, "relative")}>
      <div className="relative">
        {/* Astride the row's edge: over no letter. */}
        <ConnectionPill sync={sync} className="-top-2 z-1" />
        <div
          className="flare-tray"
          data-covered={covered || undefined}
          inert={covered}
        >
          {children}
        </div>
        {small}
      </div>
      {line !== null && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          {line}
        </div>
      )}
    </div>
  );
}
