// Holding a clue (design/solve/ASKING.md A1, A2, A5): a press that rests as long as the board's own hold
// opens its menu, by a finger or a mouse, and so does a right click. A press that lets go sooner is a tap
// and one that moves first is a scroll, both left alone. Nothing is armed until a press lands.
import { useCallback, useEffect, useMemo, useRef } from "react";
import type { Clue } from "../domain/types";
import { HOLD_MS, SLOP_PX } from "../grid/gestures";

/** Where the clue was held: its row in a list, the band on a desk, or a phone's bar. */
export type PressOn = "row" | "band" | "bar";
export type HeldBy = "touch" | "pointer" | "key";

export interface HeldClue {
  readonly clue: Clue;
  readonly on: PressOn;
  readonly by: HeldBy;
  /** What was held. The menu opens over it, and the keyboard goes back to it. */
  readonly element: HTMLElement;
}

export function useCluePress(open: (held: HeldClue) => void) {
  const opening = useRef(open);
  opening.current = open;
  const disarm = useRef<(() => void) | null>(null);
  const held = useRef(false);
  useEffect(() => () => disarm.current?.(), []);

  const press = useCallback((clue: Clue, on: PressOn) => {
    const start = (e: React.PointerEvent<HTMLElement>): void => {
      disarm.current?.();
      held.current = false;
      if (e.button !== 0 || !e.isPrimary) return;
      const element = e.currentTarget;
      const { clientX: x, clientY: y, pointerType, pointerId } = e;
      const slop =
        SLOP_PX[
          pointerType === "mouse" || pointerType === "pen"
            ? pointerType
            : "touch"
        ];
      const moved = (to: PointerEvent): void => {
        if (
          to.pointerId === pointerId &&
          Math.hypot(to.clientX - x, to.clientY - y) > slop
        )
          end();
      };
      const end = (): void => {
        clearTimeout(timer);
        window.removeEventListener("pointermove", moved);
        window.removeEventListener("pointerup", end);
        window.removeEventListener("pointercancel", end);
        window.removeEventListener("scroll", end, true);
        disarm.current = null;
      };
      const timer = setTimeout(() => {
        end();
        held.current = true;
        opening.current({
          clue,
          on,
          by: pointerType === "mouse" ? "pointer" : "touch",
          element,
        });
      }, HOLD_MS);
      disarm.current = end;
      window.addEventListener("pointermove", moved);
      window.addEventListener("pointerup", end);
      window.addEventListener("pointercancel", end);
      window.addEventListener("scroll", end, true);
    };
    const menu = (e: React.MouseEvent<HTMLElement>): void => {
      // Words somebody has selected on the band are theirs to copy, by the browser's own menu.
      const picked = window.getSelection();
      if (
        picked !== null &&
        !picked.isCollapsed &&
        picked.containsNode(e.currentTarget, true)
      )
        return;
      e.preventDefault();
      disarm.current?.();
      // A finger's long press is also a context menu on some phones, a moment before or after ours.
      if (held.current) return;
      const { pointerType } = e.nativeEvent as PointerEvent;
      held.current = pointerType === "touch";
      opening.current({
        clue,
        on,
        by:
          pointerType === "touch"
            ? "touch"
            : pointerType === ""
              ? "key"
              : "pointer",
        element: e.currentTarget,
      });
    };
    return { onPointerDown: start, onContextMenu: menu };
  }, []);

  /** The click after a hold is the finger lifting. Said once. */
  const wasHeld = useCallback((): boolean => {
    const was = held.current;
    held.current = false;
    return was;
  }, []);

  return useMemo(() => ({ press, wasHeld }), [press, wasHeld]);
}
