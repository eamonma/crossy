// The sentence in the endgame's column while the room rests on its finished board (place.ts). It lets
// the pointer through everywhere but on its own words, so the log under it still takes a drag and a
// wheel; the first one leaves rest, and the sentence with it.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import type { ColumnGeometry } from "../columnGeometry";
import { useSnap } from "../playerContext";
import { Personalities } from "./Personalities";
import { placeOf } from "./place";
import type { Place } from "./place";
import { usePersonalities } from "./usePersonalities";
import type { PersonalitiesView } from "./usePersonalities";

/** The titles' row at a phone column's top (EndgameColumn.tsx), if it is there. */
const headOf = (column: HTMLElement): HTMLElement | null =>
  column.querySelector<HTMLElement>(".ec-marquee");

/** Its height, for the list's page, which starts under it. */
export function useHeadHeight(
  page: RefObject<HTMLElement | null>,
  on: boolean,
): number {
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    const column = page.current?.closest<HTMLElement>(".er-column-page");
    const head = on && column ? headOf(column) : null;
    if (!head) return setHeight(0);
    const measure = () => setHeight(head.offsetHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(head);
    return () => ro.disconnect();
  }, [page, on]);
  return height;
}

export function PersonalitiesPlace({
  g,
  phone,
  hidden,
}: {
  g: ColumnGeometry;
  phone: boolean;
  /** Another page of the column is up. */
  hidden: boolean;
}) {
  const view = usePersonalities();
  const resting = useSnap().atRestOnFinish;
  const release = view?.release;
  useEffect(() => {
    if (!resting) release?.();
  }, [resting, release]);
  return view !== null && resting && !hidden ? (
    <Placed view={view} g={g} phone={phone} />
  ) : null;
}

function Placed({
  view,
  g,
  phone,
}: {
  view: PersonalitiesView;
  g: ColumnGeometry;
  phone: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<(Place & { over: boolean }) | null>(null);

  useLayoutEffect(() => {
    const el = words.current;
    const column = box.current?.parentElement;
    if (!el || !column) return;
    const head = headOf(column);
    const measure = () => {
      const content = el.offsetHeight;
      const next = placeOf({
        phone,
        height: column.clientHeight,
        foot: g.foot,
        line: g.line,
        pitch: g.pitch,
        head: head?.offsetHeight ?? 0,
        content,
      });
      const over = content > next.height;
      setPlace((was) =>
        was !== null &&
        was.top === next.top &&
        was.height === next.height &&
        was.over === over
          ? was
          : { ...next, over },
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    ro.observe(column);
    if (head) ro.observe(head);
    return () => ro.disconnect();
  }, [g, phone]);

  return (
    <div
      ref={box}
      className="ps-place"
      data-covers={place?.covers ? "" : undefined}
      data-over={place?.over ? "" : undefined}
      style={
        place === null
          ? { visibility: "hidden" }
          : { top: place.top, height: place.height }
      }
    >
      <div ref={words}>
        <Personalities view={view} />
      </div>
    </div>
  );
}
