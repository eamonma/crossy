// The dashed rule between the board and the clues beside it. It lights as the pointer nears, and
// drags the board's edge: the line stays under the pointer and the board takes what it leaves.
// Double-click for the usual size; Escape, mid-drag, puts back the size it had. With the keyboard on
// it the arrows move it and Enter is the usual size.
import { useRef, useState } from "react";
import { Copy } from "@crossy/copy/web";
import { shareAfter } from "./layout";
import type { Line, Solved } from "./layout";
import { layoutStore } from "./layoutStore";
import type { Hold } from "./layoutStore";

/** One press of an arrow key, in points. */
const STEP = 16;

export function BoardLine({
  line,
  solved,
  hold,
}: {
  line: Line;
  solved: Solved;
  hold: Hold;
}) {
  const [held, setHeld] = useState(false);
  const from = useRef<{
    x: number;
    solved: Solved;
    kept: number | null;
    share: number | null;
  } | null>(null);
  // Away from the board is a larger board.
  const outward = line.side === "left" ? -1 : 1;
  const set = (board: number | null, keep = true): void =>
    layoutStore.set(hold, { board: board === 1 ? null : board }, keep);
  const release = (): void => {
    from.current = null;
    setHeld(false);
  };
  const percent = Math.round(solved.share * 100);
  return (
    <div
      className="solve-line"
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={Copy.solve.layout.boardSize}
      aria-valuemin={50}
      aria-valuemax={100}
      aria-valuenow={percent}
      data-side={line.side}
      data-held={held || undefined}
      style={{ left: line.x, top: line.y, height: line.h }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        e.currentTarget.focus({ preventScroll: true });
        const kept = layoutStore.get()[hold].board;
        from.current = { x: e.clientX, solved, kept, share: null };
        setHeld(true);
      }}
      onPointerMove={(e) => {
        const start = from.current;
        if (start === null) return;
        const by = outward * (e.clientX - start.x);
        if (start.share === null && Math.abs(by) < 3) return;
        start.share = shareAfter(start.solved, by);
        set(start.share, false);
      }}
      onPointerUp={() => {
        const share = from.current?.share;
        if (share != null) set(share);
        release();
      }}
      onPointerCancel={() => {
        if (from.current !== null) set(from.current.kept, false);
        release();
      }}
      onDoubleClick={() => set(null)}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          if (from.current === null) return;
          set(from.current.kept, false);
          release();
        } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          const by = outward * (e.key === "ArrowRight" ? STEP : -STEP);
          set(shareAfter(solved, by));
        } else if (e.key === "Enter") set(null);
        else return;
        e.preventDefault();
        e.stopPropagation();
      }}
    />
  );
}
