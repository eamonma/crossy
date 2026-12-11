// The frame the endgame stands in (design/post-game/ENDGAME-SURFACE.md section 6): the board
// where it stood while solving, and the bay beside or below it, in the space the keyboard
// left. On a phone the bay is the band under the board; on a desktop it is a rail on the
// right behind a hairline. Two rules hold everywhere: the board never moves, shrinks or is
// covered, and the record lives in the bay.
//
// The room's bar is not drawn here. In a room it is the room's own toolbar, above this.
import type { CSSProperties, HTMLAttributes, ReactNode } from "react";

export function EndgameStage({
  cols,
  rows,
  board,
  boardProps,
  bayLabel,
  children,
}: {
  cols: number;
  rows: number;
  board: ReactNode;
  /** Pointer handlers for the board's place: during play, the board is the screen. */
  boardProps?: HTMLAttributes<HTMLDivElement>;
  /** The bay's spoken name, or none when the bay is empty. */
  bayLabel?: string | undefined;
  children?: ReactNode;
}) {
  return (
    <div
      className="eg-stage"
      data-testid="endgame"
      style={
        {
          "--eg-cols": cols,
          "--eg-aspect": cols / rows,
        } as CSSProperties
      }
    >
      <div className="eg-boardwrap" {...boardProps}>
        <div className="eg-boardbox">{board}</div>
      </div>
      <section className="eg-bay" aria-label={bayLabel}>
        {children}
      </section>
    </div>
  );
}
