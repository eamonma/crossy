// Where the board stands in the waiting room, and all that says so: the room's own stage, the board's own
// box and the reactions' row under it (LiveApp.tsx), so that the board has not moved when the clues land.
// The room's frame can change under it, and this is the one place in Slop that then has to.
//
// The line that says what is happening is about the board, so it hangs from the board's box: over it and as
// wide as it, and what can be done about it under it. Neither is in the flow, so neither moves the board.
import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ReactionTray, TRAY_ROW } from "../reactions/ReactionTray";
import { DEFAULT_RESOLVED_REACTION_SET } from "../reactions/reactionSet";

/** The rows the room has over its stage: the toolbar is drawn, and the clue's strip is only kept free. */
export const ClueHold = () => <div className="slop-hold" aria-hidden />;

export function BoardPlace({
  size,
  line,
  under,
  children,
}: {
  size: number;
  /** What is happening. */
  line: string;
  under: string | null;
  children: ReactNode;
}) {
  return (
    <div
      className="slop-stage board-stage"
      style={
        {
          "--board-cols": size,
          "--board-aspect": "1 / 1",
        } as CSSProperties
      }
    >
      <div
        className="board-fit board-scroll relative"
        style={{ aspectRatio: "1 / 1" }}
      >
        <p className="slop-line">{line}</p>
        {children}
        {under !== null && (
          <div className="slop-under">
            <p>{under}</p>
          </div>
        )}
      </div>
      <div className={cn(TRAY_ROW, "invisible hidden md:flex")} inert>
        <ReactionTray
          options={DEFAULT_RESOLVED_REACTION_SET.options}
          onReact={() => {}}
          disabled
        />
      </div>
    </div>
  );
}
