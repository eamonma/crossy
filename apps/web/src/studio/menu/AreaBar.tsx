// The commands beside a selected area, and what clearing it would take: how many letters are in it,
// which of them stay because they are locked, and which entries outside it would lose one. On a
// computer it stands where it covers least; on a phone it is a strip under the tabs.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Cross2Icon } from "@radix-ui/react-icons";
import { Button } from "@/components/ui/button";
import { useSource } from "../../grid/source";
import type { MutableSource, Source } from "../../grid/source";
import { clearing } from "../actions/clearing";
import { rowOf, useActionsNow } from "../actions/rows";
import type { Rect } from "../layout/solve";
import { lettersIn, takesFrom } from "../actions/says";
import { whereIs } from "../actions/where";
import { words } from "../actions/words";
import type {
  ActionContext,
  BoardMarks,
  GridSlices,
  StudioAction,
} from "../contracts";
import { ActionButton } from "./ActionButton";
import { AREA_BAR, pick } from "./menus";
import { placeBar } from "./placeBar";
import type { Box } from "./placeBar";

const NONE: ReadonlySet<number> = new Set();

export interface AreaBarProps {
  context: ActionContext;
  actions: readonly StudioAction[];
  form: "desktop" | "phone";
  marks: Source<BoardMarks>;
  losing: MutableSource<ReadonlySet<number>>;
  /** The menu is open, so the bar steps aside. */
  quiet: boolean;
  /** On a phone: the place of the tab in front, which the strip stands at the top of. */
  front: Rect | null;
  /** Whether it found a place. Without one, its commands are in the toolbar. */
  onPlace: (placed: boolean) => void;
}

/** Mounted while there is an area. */
export function AreaBar(props: AreaBarProps) {
  const { context } = props;
  useActionsNow(context);
  const { area } = whereIs(context);
  return area === null ? null : <Bar {...props} area={area} />;
}

function Bar({
  context,
  actions,
  form,
  marks,
  losing,
  quiet,
  front,
  onPlace,
  area,
}: AreaBarProps & { area: readonly number[] }) {
  const phone = form === "phone";
  const { view } = context.studio.read();
  const { selecting } = context.studio.session.read();
  const about = clearing(view, area);
  const rows = pick(AREA_BAR, actions, context).map((action) =>
    rowOf(action, context, actions),
  );
  useEffect(() => () => losing.set(NONE), [losing]);

  const notes = [
    lettersIn(about),
    about.locked.length > 0 && about.losing.length > 0
      ? words.lockedStay({ count: about.locked.length })
      : null,
    takesFrom(about),
  ].filter((note) => note !== null);

  const buttons = (tip: "top" | "right" | null) =>
    rows.map((row) => (
      <ActionButton
        key={row.id}
        row={row}
        context={context}
        losing={losing}
        tip={tip}
        variant={phone ? "secondary" : "ghost"}
      />
    ));
  const note = notes.length > 0 && (
    <p className="st-area-note" role="status">
      {notes.map((line, i) => (
        <span key={i}>{line}</span>
      ))}
    </p>
  );
  const done = (): void => context.studio.session.set({ area: null });

  if (phone)
    return (
      <div
        role="toolbar"
        aria-label={words.bar.label}
        className="st-area"
        data-form="phone"
        style={front === null ? undefined : { left: front.x, top: front.y }}
      >
        <div className="st-area-head">
          <span>
            <b>{words.menu.squares({ count: area.length })}</b>
            {selecting && <small>{words.bar.hint}</small>}
          </span>
          <Button variant="ghost" size="lg" onClick={done}>
            {words.bar.done}
          </Button>
        </div>
        <div className="st-area-buttons">{buttons(null)}</div>
        {note}
      </div>
    );
  return (
    <Standing
      area={area}
      marks={marks}
      slices={view.slices}
      quiet={quiet}
      onPlace={onPlace}
      // Its size follows what is in it.
      holds={`${rows.map((row) => row.short).join()} ${notes.join()}`}
    >
      {(upright) => (
        <>
          <div className="st-area-buttons">
            <span className="st-area-count" aria-hidden>
              {area.length}
            </span>
            {buttons(upright ? "right" : "top")}
            <Button
              variant="ghost"
              size="icon-lg"
              aria-label={words.deselect}
              title={words.deselect}
              onClick={done}
            >
              <Cross2Icon />
            </Button>
          </div>
          {note}
        </>
      )}
    </Standing>
  );
}

/** The bar's frame on a computer: measured in both its shapes, then put where it covers least. */
function Standing({
  area,
  marks,
  slices,
  quiet,
  onPlace,
  holds,
  children,
}: {
  area: readonly number[];
  marks: Source<BoardMarks>;
  slices: Pick<GridSlices, "shape" | "letters">;
  quiet: boolean;
  onPlace: (placed: boolean) => void;
  holds: string;
  children: (upright: boolean) => ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ at: Box; upright: boolean } | null>(
    null,
  );
  const { errors } = useSource(marks);
  const { shape, letters } = slices;
  const busy = usePressing();
  const [size, setSize] = useState(0);

  useEffect(() => {
    const room = ref.current?.parentElement;
    if (room == null || typeof ResizeObserver === "undefined") return;
    const again = (): void => setSize((n) => n + 1);
    const observer = new ResizeObserver(again);
    observer.observe(room);
    const svg = room.querySelector("svg.board");
    if (svg !== null) observer.observe(svg);
    // What is said at the foot of the grid comes and goes, and the bar never covers it.
    const words = new MutationObserver(again);
    for (const place of room.querySelectorAll(".st-notice, .st-autofill"))
      words.observe(place, { childList: true });
    // The grid pans when its squares would be too small to read.
    room.addEventListener("scroll", again, { capture: true, passive: true });
    return () => {
      observer.disconnect();
      words.disconnect();
      room.removeEventListener("scroll", again, { capture: true });
    };
  }, []);

  useLayoutEffect(() => {
    const bar = ref.current;
    const room = bar?.parentElement;
    const svg = room?.querySelector("svg.board");
    if (bar == null || room == null || svg == null || busy) return;
    const from = room.getBoundingClientRect();
    const boxIn = (element: Element): Box => {
      const { left, top, width, height } = element.getBoundingClientRect();
      return { x: left - from.left, y: top - from.top, w: width, h: height };
    };
    const measure = (upright: boolean) => {
      bar.toggleAttribute("data-upright", upright);
      return { w: bar.offsetWidth, h: bar.offsetHeight };
    };
    const sizes = [measure(false), measure(true)];
    const at = placeBar({
      room: { w: from.width, h: from.height },
      grid: boxIn(svg),
      shape,
      area,
      errors,
      letters: letters.keys(),
      panels: [
        ...room.querySelectorAll(
          '.st-panel:not([hidden]):not([data-panel="grid"]), .st-notice-card, .st-autofill > section',
        ),
      ].map(boxIn),
      sizes,
    });
    const upright = at !== null && at.h === sizes[1]!.h && at.w === sizes[1]!.w;
    bar.toggleAttribute("data-upright", upright);
    setPlace(at === null ? null : { at, upright });
    onPlace(at !== null);
  }, [area, errors, shape, letters, holds, busy, size, onPlace]);
  useEffect(() => () => onPlace(true), [onPlace]);

  return (
    <div
      ref={ref}
      role="toolbar"
      aria-label={words.bar.label}
      className="st-area"
      data-upright={place?.upright || undefined}
      data-quiet={quiet || busy || place === null || undefined}
      style={
        place === null
          ? undefined
          : { transform: `translate(${place.at.x}px, ${place.at.y}px)` }
      }
      // The grid keeps the keyboard, so the next key still means the area.
      onPointerDown={(e) => e.preventDefault()}
    >
      {children(place?.upright === true)}
    </div>
  );
}

/** A button of the pointer is down, or Shift is held to stretch the area: the bar is out of the way
 * until it is let go. */
function usePressing(): boolean {
  const [pressing, setPressing] = useState(false);
  useEffect(() => {
    const onBar = (e: Event): boolean =>
      e.target instanceof Element && e.target.closest(".st-area") !== null;
    const down = (e: PointerEvent): void => {
      if (!onBar(e)) setPressing(true);
    };
    const up = (): void => setPressing(false);
    const key = (e: KeyboardEvent): void => {
      if (e.key === "Shift") setPressing(e.type === "keydown");
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    window.addEventListener("keydown", key, true);
    window.addEventListener("keyup", key, true);
    window.addEventListener("blur", up);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("keyup", key, true);
      window.removeEventListener("blur", up);
    };
  }, []);
  return pressing;
}
