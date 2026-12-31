// Where the board stands in the waiting room, and all that says so. On a desk or a tablet that is the
// solve page's own frame (solveLayout/, design/solve/FRAME.md): it takes the window and the grid's size,
// and the person's own layout, so the board stands where their room will have it and has not moved when
// the clues land. On a phone the rows are the room's: the clue's strip, the stage and the reactions' row
// (LiveApp.tsx).
//
// The line that says what is happening is about the board, so it hangs from the board's box: over it and as
// wide as it, and what can be done about it under it. Neither is in the flow, so neither moves the board.
// In a short window the board has the whole height, and the line stands beside it, where the clue will.
import { useMemo } from "react";
import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ReactionTray, TRAY_ROW } from "../reactions/ReactionTray";
import { DEFAULT_RESOLVED_REACTION_SET } from "../reactions/reactionSet";
import { SolveFrame, blankShape } from "../solveLayout/SolveFrame";
import { useOpensWithKeys } from "../solveLayout/desk";

/** Everything under the bar: the board and what stands beside it, which takes `data-place="beyond"`. */
export function RoomFrame({
  size,
  typed,
  children,
}: {
  size: number;
  /** The person will type in the room, so a tablet's keys will stand in it. */
  typed: boolean;
  children: ReactNode;
}) {
  const shape = useMemo(() => blankShape(size), [size]);
  const keys = useOpensWithKeys() && typed;
  return (
    <>
      <SolveFrame shape={shape} keys={keys ? "standing" : undefined}>
        {/* A phone's clue strip, which is only kept free. */}
        <div className="slop-hold md:hidden" aria-hidden />
        <div className="slop-body solve-flow">{children}</div>
      </SolveFrame>
      {/* And a tablet's keys. */}
      {keys && <div className="slop-keys" aria-hidden />}
    </>
  );
}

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
      data-place="stage"
      className="slop-stage board-stage"
      style={
        {
          "--board-cols": size,
          "--board-aspect": "1 / 1",
        } as CSSProperties
      }
    >
      <div
        data-place="board"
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
      <div
        data-place="tray"
        className={cn(TRAY_ROW, "invisible hidden md:flex")}
        inert
      >
        <ReactionTray
          options={DEFAULT_RESOLVED_REACTION_SET.options}
          onReact={() => {}}
          disabled
        />
      </div>
    </div>
  );
}
