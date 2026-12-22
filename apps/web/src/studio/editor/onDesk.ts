// Small things the parts of the frame share: a rectangle as a style, and a press followed until it
// is let go.
import type { CSSProperties } from "react";
import type { Rect } from "../layout/solve";

export const at = ({ x, y, w, h }: Rect, top = 0): CSSProperties => {
  // Whole points, from both edges, so neighbours always meet.
  const [left, up] = [Math.round(x), Math.round(y + top)];
  return {
    left,
    top: up,
    width: Math.round(x + w) - left,
    height: Math.round(y + h + top) - up,
  };
};

/**
 * Follow a press wherever it goes. `move` hears every move of that pointer, `end` hears how it
 * ended, once: let go, or called off by Escape or by the browser. Escape is taken only while
 * `busy` says there is something to call off.
 */
export function followPointer(
  pointerId: number,
  {
    move,
    end,
    busy,
  }: {
    move: (event: PointerEvent) => void;
    end: (letGo: boolean) => void;
    busy: () => boolean;
  },
): void {
  const onMove = (event: PointerEvent): void => {
    if (event.pointerId === pointerId) move(event);
  };
  const onUp = (event: PointerEvent): void => {
    if (event.pointerId === pointerId) stop(true);
  };
  const onCancel = (event: PointerEvent): void => {
    if (event.pointerId === pointerId) stop(false);
  };
  const onKey = (event: KeyboardEvent): void => {
    if (event.key !== "Escape" || !busy()) return;
    event.preventDefault();
    event.stopPropagation();
    stop(false);
  };
  function stop(letGo: boolean): void {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onCancel);
    window.removeEventListener("keydown", onKey, true);
    end(letGo);
  }
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onCancel);
  window.addEventListener("keydown", onKey, true);
}
