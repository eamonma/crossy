// A strip of the grid, for a phone where clues are written: the cursor's entry in the middle.
import { useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";
import type { Shape } from "../../grid/units";
import { colOf, rowOf } from "../../grid/units";
import { stripScroll } from "../layout/phoneRoom";

export function useStrip(
  stage: RefObject<HTMLElement | null>,
  cell: number | null,
  shape: Shape,
  cursor: number,
  entry: readonly number[] | undefined,
  still: boolean,
): void {
  const was = useRef<number | null>(null);
  const first = entry?.[0] ?? cursor;
  const last = entry?.at(-1) ?? cursor;
  useLayoutEffect(() => {
    const box = stage.current;
    const opened = was.current !== cell;
    was.current = cell;
    if (box === null || cell === null) return;
    const place = (behavior: ScrollBehavior): void => {
      const height = box.clientHeight;
      box.scrollTo({
        behavior,
        left: (colOf(shape, cursor) + 0.5) * cell - box.clientWidth / 2,
        top: stripScroll({
          cell,
          rows: shape.rows,
          height,
          first: rowOf(shape, first),
          last: rowOf(shape, last),
          at: rowOf(shape, cursor),
        }),
      });
    };
    place(opened || still ? "auto" : "smooth");
    if (typeof ResizeObserver === "undefined") return;
    // The strip is thinner while the system keyboard is up.
    let tall = box.clientHeight;
    const sizes = new ResizeObserver(() => {
      if (box.clientHeight === tall) return;
      tall = box.clientHeight;
      place("auto");
    });
    sizes.observe(box);
    return () => sizes.disconnect();
  }, [stage, cell, shape, cursor, first, last, still]);
}
