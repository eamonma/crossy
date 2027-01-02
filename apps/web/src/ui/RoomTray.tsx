// The reactions' row under the board, and what lies over it for a while: a lost connection, a call to the room, a vote
// to check, somebody asking about a clue. None of them is in the flow, so nothing moves for them, and here they are over
// no clue (design/solve/ASKING.md A27). Which of them has the row is ui/roomPlaces.ts's to say.
import type { ReactNode } from "react";
import { TRAY_ROW } from "../reactions/ReactionTray";
import { cn } from "@/lib/utils";
import type { RoomPlaces } from "./roomPlaces";

type Over = NonNullable<RoomPlaces["overReactions"]>;

export function RoomTray({
  children,
  over,
  lines,
  covered,
  small,
}: {
  /** The reactions. */
  children: ReactNode;
  /** Which of the lines lies over them. */
  over: Over | null;
  lines: Readonly<Record<Over, ReactNode>>;
  /** They are out of sight and reach under the line, until it begins to go. */
  covered: boolean;
  /** What stands beside them once its line is done. A line is wider than they are, and has its room. */
  small: ReactNode;
}) {
  const line = over && lines[over];
  return (
    <div data-place="tray" className={cn(TRAY_ROW, "relative")}>
      <div className="relative">
        <div
          className="flare-tray"
          data-covered={covered || undefined}
          inert={covered}
        >
          {children}
        </div>
        {line === null && small}
      </div>
      {line !== null && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          {line}
        </div>
      )}
    </div>
  );
}
