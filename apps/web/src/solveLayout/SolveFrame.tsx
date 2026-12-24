// The solve page's one frame (design/solve/FRAME.md). The loading page, the live room, its check
// vote, the finish and the finished room all stand in it, and so does Slop's waiting room, so the
// board holds still from one to the next.
//
// On a desk or a tablet layout.ts gives every panel a rect, and a panel reads its own from the
// frame's CSS variables by its `data-place` (frame.css). Nothing moves in the document when a panel
// moves on the page, so focus, scroll and the order a screen reader hears are the same in every
// arrangement: the chosen clue, the board, the reactions, Across, Down. A phone has no rects: the
// same markup in its own flow, as before.
//
// The frame reads its size before the first paint, and after that only the window, or the person's
// own choice, changes it.
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { CSSProperties, ReactNode } from "react";
import type { Puzzle } from "../domain/types";
import { cn } from "@/lib/utils";
import { solve } from "./layout";
import type { Ask, Rect, Shape, Solved } from "./layout";
import { holdOf, layoutStore, useLayouts } from "./layoutStore";
import { BoardLine } from "./BoardLine";
import "./frame.css";

const DESK = "(min-width: 48rem)";
const watchDesk = (notify: () => void): (() => void) => {
  const query = window.matchMedia(DESK);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
};
const isDesk = (): boolean => window.matchMedia(DESK).matches;

export const shapeOf = (puzzle: Puzzle): Shape => ({
  cols: puzzle.cols,
  rows: puzzle.rows,
  across: puzzle.acrossClues.map((c) => c.text?.length ?? 0),
  down: puzzle.downClues.map((c) => c.text?.length ?? 0),
});
/** A grid of this size whose clues have not arrived. */
export const blankShape = (size = 15): Shape => {
  const clues = Array.from({ length: Math.round(size * 2.5) }, () => 28);
  return { cols: size, rows: size, across: clues, down: clues };
};

export interface FrameState {
  readonly solved: Solved;
  readonly hidden: boolean;
}
const FrameContext = createContext<FrameState | null>(null);
/** The frame a panel stands in, or null on a phone. */
export const useFrameState = (): FrameState | null => useContext(FrameContext);

const NAMES = [
  "band",
  "board",
  "tray",
  "across",
  "down",
  "story",
  "spare",
  "beyond",
] as const;
function variables(solved: Solved): CSSProperties {
  const style: Record<string, string> = {};
  for (const name of NAMES) {
    const rect: Rect | null = solved[name];
    if (rect === null) continue;
    for (const side of ["x", "y", "w", "h"] as const)
      style[`--${name}-${side}`] = `${rect[side]}px`;
  }
  return style as CSSProperties;
}

export function SolveFrame({
  shape,
  solving = false,
  className,
  children,
  ...rest
}: {
  shape: Shape;
  /** The puzzle is being solved here: the clues can be moved, and the board resized. */
  solving?: boolean;
  className?: string;
  children: ReactNode;
} & Omit<React.ComponentProps<"div">, "children">) {
  const ref = useRef<HTMLDivElement>(null);
  const desk = useSyncExternalStore(watchDesk, isDesk, () => true);
  const [room, setRoom] = useState<Pick<Ask, "width" | "height" | "em"> | null>(
    null,
  );
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null || !desk) return;
    const read = (): void => {
      const now = {
        width: el.clientWidth,
        height: el.clientHeight,
        em: parseFloat(getComputedStyle(document.documentElement).fontSize),
      };
      setRoom((was) =>
        was !== null &&
        was.width === now.width &&
        was.height === now.height &&
        was.em === now.em
          ? was
          : now,
      );
    };
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, [desk]);

  const layouts = useLayouts();
  const hold = room === null ? "wide" : holdOf(room);
  const { place, board, hidden } = layouts[hold];
  const ask = useMemo<Ask | null>(
    () =>
      !desk || room === null || room.height === 0
        ? null
        : { ...room, shape, place, board },
    [desk, room, shape, place, board],
  );
  const state = useMemo<FrameState | null>(
    () => (ask === null ? null : { solved: solve(ask), hidden }),
    [ask, hidden],
  );

  useEffect(() => {
    if (!solving) return;
    layoutStore.ask(ask);
  }, [solving, ask]);
  useEffect(() => {
    if (!solving) return;
    return () => layoutStore.ask(null);
  }, [solving]);

  const arranging = solving && state !== null;
  useEffect(() => {
    if (!arranging) return;
    const onKeyDown = (e: KeyboardEvent): void => {
      if (!isHideKey(e)) return;
      e.preventDefault();
      layoutStore.set(hold, { hidden: !layoutStore.get()[hold].hidden });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [arranging, hold]);

  return (
    <div
      {...rest}
      ref={ref}
      className={cn("solve-frame", className)}
      data-framed={state?.solved.place}
      // The band and the reactions stand beside the board.
      data-short={
        state !== null && state.solved.band.y > state.solved.board.y - 1
          ? ""
          : undefined
      }
      style={
        state === null
          ? rest.style
          : { ...rest.style, ...variables(state.solved) }
      }
    >
      <FrameContext.Provider value={state}>
        {children}
        {arranging &&
          !hidden &&
          state.solved.lines.map((line) => (
            <BoardLine
              key={line.side}
              line={line}
              solved={state.solved}
              hold={hold}
            />
          ))}
      </FrameContext.Provider>
    </div>
  );
}

/** The key that puts the clues out of sight, and brings them back. */
export const HIDE_KEY = "\\";
export function isHideKey(e: KeyboardEvent): boolean {
  if (e.key !== HIDE_KEY || e.metaKey || e.ctrlKey || e.altKey || e.repeat)
    return false;
  const at = e.target;
  return !(
    typeof Element !== "undefined" &&
    at instanceof Element &&
    at.closest("input, textarea, select, [contenteditable], [role=dialog]")
  );
}
