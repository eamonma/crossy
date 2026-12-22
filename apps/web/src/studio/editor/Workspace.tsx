// The room under the top bar: the grid and its panels, and every way to move and size them.
//
// Each panel has one element for as long as the puzzle is open, and it is never moved in the page:
// a layout is only a position and a size on it. So a panel dragged to another column, put behind a
// tab or collapsed keeps its scroll position, its focus and anything half typed. The same is true
// between the computer and the phone form.
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { CSSProperties, KeyboardEvent, ReactNode } from "react";
import { PlusIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import { Keyboard } from "../../ui/Keyboard";
import { BOARD_KEYS, focusBoard, useStudio } from "../contracts";
import type {
  ActionRegistry,
  KeyBinding,
  PanelDefinition,
  PanelId,
  PanelProps,
  StudioAction,
  StudioBoardComponent,
} from "../contracts";
import {
  addPanel,
  bringToFront,
  collapseColumn,
  placeOf,
  sizeCells,
  sizeColumn,
} from "../layout/format";
import type { Layout } from "../layout/format";
import type { LayoutStore } from "../layout/layoutStore";
import { placeInWords } from "../layout/moveWords";
import { nearest, placeAt, placesFor } from "../layout/moving";
import type { Place } from "../layout/moving";
import { phoneTabs } from "../layout/presets";
import { dragLine, rangeOf, solve } from "../layout/solve";
import type { Desk, Landed, Line, Rect, SolvedCell } from "../layout/solve";
import { BOOK, PANELS, panelTab, panelTitle } from "../panels";
import { PanelMenu } from "./PanelMenu";

const words = Copy.studio.panel;
/** The row of hidden panels while a layout is being edited. */
const SHELF = 48;
/** A press becomes a drag after this much travel. */
const DRAG_AFTER = 6;
const PHONE_TABS = 48;

export type PhoneTab = PanelId | "keyboard";

export interface WorkspaceProps {
  layouts: LayoutStore;
  Board: StudioBoardComponent;
  panelProps: Omit<PanelProps, "form">;
  form: "desktop" | "phone";
  phoneTab: PhoneTab;
  onPhoneTab: (tab: PhoneTab) => void;
  /** Where commands about the room are added. */
  registry: ActionRegistry;
  /** Say something to a screen reader. */
  say: (text: string) => void;
  onClosed: (panel: PanelId) => void;
}

/** A line being dragged, or a panel being moved: what the desk shows until it is let go. */
type Moving = {
  id: PanelId;
  places: readonly Place[];
  place: Place | null;
  /** Where the pointer is, in the desk; null when it is moved with the keys. */
  pointer: { x: number; y: number } | null;
};
interface Sizing {
  line: Line;
  layout: Layout;
  landed: Landed;
  pointer: { x: number; y: number };
}

const lineKey = (line: Line): string =>
  line.kind === "column"
    ? `column-${line.after}`
    : `row-${line.column}-${line.after}`;
const at = ({ x, y, w, h }: Rect, top = 0): CSSProperties => {
  // Whole points, from both edges, so neighbours always meet.
  const [left, up] = [Math.round(x), Math.round(y + top)];
  return {
    left,
    top: up,
    width: Math.round(x + w) - left,
    height: Math.round(y + h + top) - up,
  };
};

function useSize(): [React.RefObject<HTMLDivElement | null>, Room | null] {
  const ref = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<Room | null>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null) return;
    const measure = (): void =>
      setRoom({
        width: element.clientWidth,
        height: element.clientHeight,
        windowWidth: window.innerWidth,
        windowHeight: window.innerHeight,
      });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, room];
}
type Room = Pick<Desk, "width" | "height" | "windowWidth" | "windowHeight">;

export function Workspace(props: WorkspaceProps) {
  const { layouts, Board, panelProps, form, say } = props;
  const { studio } = panelProps;
  const state = useSyncExternalStore(layouts.subscribe, layouts.read);
  const shape = useStudio(studio, (s) => s.view.slices.shape);
  const [ref, room] = useSize();
  const [moving, setMoving] = useState<Moving | null>(null);
  const [sizing, setSizing] = useState<Sizing | null>(null);
  const phone = form === "phone";
  const editing = state.editing && !phone;
  const top = editing && state.maximized === null ? SHELF : 0;

  const desk = useMemo<Desk | null>(
    () =>
      room === null
        ? null
        : {
            ...room,
            height: room.height - top,
            gridSize: Math.max(shape.rows, shape.cols),
            panels: BOOK,
            names: editing,
            maximized: state.maximized,
          },
    [room, top, shape, editing, state.maximized],
  );
  const layout = sizing?.layout ?? state.layout;
  const solved = useMemo(
    () => (desk === null || phone ? null : solve(layout, desk)),
    [desk, layout, phone],
  );

  const tabs = useMemo(() => phoneTabs(state.layout, BOOK), [state.layout]);
  const phoneTab =
    props.phoneTab !== "keyboard" && !tabs.includes(props.phoneTab)
      ? "keyboard"
      : props.phoneTab;
  const rects = useMemo<ReadonlyMap<PanelId, Rect>>(() => {
    if (solved !== null) return solved.rects;
    if (room === null) return new Map();
    // A phone: the whole grid across the top, then the tabs, then the one in front.
    const { width: w, height } = room;
    const tall = Math.min((w * shape.rows) / shape.cols, 0.58 * height);
    const below = tall + PHONE_TABS;
    const found = new Map<PanelId, Rect>([
      ["grid", { x: 0, y: 0, w, h: tall }],
    ]);
    if (phoneTab !== "keyboard")
      found.set(phoneTab, { x: 0, y: below, w, h: height - below });
    return found;
  }, [solved, room, shape, phoneTab]);

  /** Focus a panel's name once the change that moved it is on the page. */
  const wantsFocus = useRef<PanelId | null>(null);
  useEffect(() => {
    const id = wantsFocus.current;
    if (id === null) return;
    wantsFocus.current = null;
    ref.current
      ?.querySelector<HTMLElement>(`[data-handle="${id}"]`)
      ?.focus({ preventScroll: true });
  });
  /** Make a change, say it, and put focus back on the panel's name. */
  const change = useCallback(
    (next: Layout | null, id: PanelId, text: string): void => {
      wantsFocus.current = id;
      if (layouts.change(next)) say(text);
    },
    [layouts, say],
  );

  // The grid takes the keyboard as soon as there is room to draw it.
  const drawn = room !== null;
  useEffect(() => {
    if (drawn && ref.current !== null) focusBoard(ref.current);
  }, [drawn, ref]);

  // ---- moving a panel
  const placesOf = (id: PanelId): Place[] =>
    desk === null ? [] : placesFor(state.layout, id, desk);
  const startKeys = (id: PanelId): void => {
    const places = placesOf(id);
    if (places.length === 0) return say(Copy.studio.move.nowhere);
    const from = solved?.rects.get(id) ?? null;
    const place = places[nearest(places, from)]!;
    setMoving({ id, places, place, pointer: null });
  };
  const endMove = (land: boolean): void => {
    if (moving === null) return;
    const { id, place } = moving;
    setMoving(null);
    if (!land || place === null) {
      wantsFocus.current = id;
      return say(Copy.studio.said.canceled);
    }
    const said = Copy.studio.said.moved({
      panel: panelTitle(id),
      place: placeInWords(place.target, panelTitle),
    });
    change(place.next, id, said);
  };

  /** Follow a press on a panel's name until it is let go: a click, or a move. */
  const pressed = useRef(false);
  const onPress = (id: PanelId, e: React.PointerEvent): void => {
    if (e.button !== 0 || desk === null || solved === null) return;
    if (state.maximized !== null) return;
    pressed.current = false;
    const box = ref.current!.getBoundingClientRect();
    const start = { x: e.clientX, y: e.clientY };
    const { pointerId } = e;
    let live: Moving | null = null;
    const show = (next: Moving | null): void => {
      live = next;
      setMoving(next);
    };
    const move = (event: PointerEvent): void => {
      if (event.pointerId !== pointerId) return;
      const travel = Math.hypot(
        event.clientX - start.x,
        event.clientY - start.y,
      );
      if (live === null && travel < DRAG_AFTER) return;
      event.preventDefault();
      pressed.current = true;
      const pointer = {
        x: event.clientX - box.left,
        y: event.clientY - box.top - top,
      };
      const places = live?.places ?? placesOf(id);
      const place = placeAt(state.layout, solved, places, id, pointer);
      show({ id, places, place, pointer });
    };
    const stop = (land: boolean): void => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key, true);
      const was = live;
      if (was === null) return;
      show(null);
      if (!land || was.place === null) return;
      change(
        was.place.next,
        id,
        Copy.studio.said.moved({
          panel: panelTitle(id),
          place: placeInWords(was.place.target, panelTitle),
        }),
      );
    };
    const up = (event: PointerEvent): void => {
      if (event.pointerId === pointerId) stop(true);
    };
    const cancel = (): void => stop(false);
    const key = (event: globalThis.KeyboardEvent): void => {
      if (event.key !== "Escape" || live === null) return;
      event.preventDefault();
      event.stopPropagation();
      stop(false);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key, true);
  };

  // ---- sizing
  const onLinePress = (line: Line, e: React.PointerEvent): void => {
    if (e.button !== 0 || solved === null || !line.live) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).focus({ preventScroll: true });
    const box = ref.current!.getBoundingClientRect();
    const { pointerId } = e;
    const from = state.layout;
    let live: Sizing | null = null;
    let frame = 0;
    let last: PointerEvent | null = null;
    const step = (): void => {
      frame = 0;
      if (last === null) return;
      const pointer = {
        x: last.clientX - box.left,
        y: last.clientY - box.top - top,
      };
      const dragged = dragLine(from, solved, line, pointer, last.altKey);
      live = { line, pointer, ...dragged };
      setSizing(live);
    };
    const move = (event: PointerEvent): void => {
      if (event.pointerId !== pointerId) return;
      last = event;
      frame ||= requestAnimationFrame(step);
    };
    const stop = (keep: boolean): void => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key, true);
      if (frame !== 0) {
        cancelAnimationFrame(frame);
        step();
      }
      if (keep && live !== null) layouts.change(live.layout);
      setSizing(null);
    };
    const up = (event: PointerEvent): void => {
      if (event.pointerId === pointerId) stop(true);
    };
    const cancel = (): void => stop(false);
    const key = (event: globalThis.KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      stop(false);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key, true);
  };
  const resetLine = (line: Line): void => {
    if (line.kind === "column") {
      const first = sizeColumn(state.layout, line.after, null) ?? state.layout;
      layouts.change(sizeColumn(first, line.after + 1, null) ?? first);
    } else {
      const cells = state.layout.cols[line.column]!.cells;
      layouts.change(
        sizeCells(
          state.layout,
          line.column,
          cells.map(() => null),
        ),
      );
    }
  };
  /** The same line from the keyboard: arrows move it, Home and End go to its limits, Enter
   * collapses the panel beside it (the window splitter pattern). */
  const onLineKey = (line: Line, e: KeyboardEvent): void => {
    if (solved === null || e.metaKey || e.ctrlKey) return;
    const range = rangeOf(state.layout, solved, line);
    const column = line.kind === "column";
    const on = column ? line.x : line.y;
    const step = e.shiftKey ? 48 : 16;
    const less = range.size - range.min;
    const more = range.max - range.size;
    const [back, forward] = range.before ? [less, more] : [more, less];
    let to: number;
    if (e.key === (column ? "ArrowRight" : "ArrowDown")) to = on + step;
    else if (e.key === (column ? "ArrowLeft" : "ArrowUp")) to = on - step;
    else if (e.key === "Home") to = range.before ? on - less : on + less;
    else if (e.key === "End") to = range.before ? on + more : on - more;
    else if (e.key === "Enter" && column) {
      e.preventDefault();
      const side = placeOf(state.layout, range.panel)!.column;
      change(
        collapseColumn(state.layout, side),
        range.panel,
        Copy.studio.said.collapsed({ panel: panelTitle(range.panel) }),
      );
      return;
    } else return;
    e.preventDefault();
    const point = Math.min(on + forward, Math.max(on - back, to));
    const moved = dragLine(
      state.layout,
      solved,
      line,
      column ? { x: point, y: 0 } : { x: 0, y: point },
      true,
    );
    layouts.change(moved.layout, { join: lineKey(line) });
  };
  /** Sizing from a panel's menu: the same limits, one step at a time. */
  const nudge = (id: PanelId, axis: "width" | "height", by: number): void => {
    if (solved === null) return;
    const place = placeOf(state.layout, id)!;
    const line = solved.lines.find((l) => {
      if (axis === "width")
        return (
          l.kind === "column" &&
          rangeOf(state.layout, solved, l).panel ===
            state.layout.cols[place.column]!.cells[0]!.on
        );
      return (
        l.kind === "row" &&
        l.column === place.column &&
        (l.after === place.cell || l.after === place.cell - 1)
      );
    });
    if (line === undefined || !line.live) return;
    const range = rangeOf(state.layout, solved, line);
    const before =
      range.before && (axis === "width" || line.after === place.cell);
    const on = axis === "width" ? line.x : line.y;
    const point = before ? on + by : on - by;
    const moved = dragLine(
      state.layout,
      solved,
      line,
      { x: point, y: point },
      true,
    );
    if (moved.landed !== "collapse")
      layouts.change(moved.layout, { join: `${axis}-${id}` });
  };

  // ---- keys that belong to the whole room
  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || phone) return;
    if (e.key === "Escape" && state.maximized !== null) {
      e.preventDefault();
      maximize(state.maximized!, false);
      return;
    }
  };
  // F6 goes from the grid to each panel and round again, as in a desktop app. The grid takes Tab,
  // so this is the way out of it.
  const step = (by: 1 | -1): void => {
    const within = ref.current;
    if (within === null || solved === null) return;
    const stops = solved.cells.flatMap((cell) =>
      cell.state === "rail" ? [] : [cell.on],
    );
    if (stops.length === 0) return;
    const from = within.contains(document.activeElement)
      ? document.activeElement
      : null;
    const here =
      from?.closest<HTMLElement>("[data-handle]")?.dataset["handle"] ??
      from?.closest<HTMLElement>("[data-panel]")?.dataset["panel"];
    const i = stops.indexOf(here as PanelId);
    const next =
      stops[(Math.max(i, by < 0 ? 0 : -1) + by + stops.length) % stops.length]!;
    if (next === "grid") focusBoard(within);
    else within.querySelector<HTMLElement>(`[data-handle="${next}"]`)?.focus();
  };
  const latestStep = useRef(step);
  useEffect(() => {
    latestStep.current = step;
  });
  const { registry } = props;
  useEffect(() => {
    if (phone) return;
    const go = (
      id: string,
      title: string,
      key: KeyBinding,
      by: 1 | -1,
    ): StudioAction => ({
      id,
      title,
      group: "layout",
      target: "layout",
      keys: [key],
      enabled: () => true,
      run: () => latestStep.current(by),
    });
    const { nextPanel, previousPanel } = Copy.studio.actions;
    return registry.add([
      go("layout.next", nextPanel, { key: "F6" }, 1),
      go("layout.previous", previousPanel, { key: "F6", shift: true }, -1),
    ]);
  }, [registry, phone]);

  // ---- drawing
  const shown = useRef(new Set<PanelId>());
  for (const id of rects.keys()) shown.current.add(id);
  const maximize = (id: PanelId, on: boolean): void => {
    wantsFocus.current = id;
    layouts.maximize(on ? id : null);
    say(
      on
        ? Copy.studio.said.maximized({ panel: panelTitle(id) })
        : Copy.studio.said.restored,
    );
  };
  const menuFor = (id: PanelId, trigger: ReactNode): ReactNode => (
    <PanelMenu
      id={id}
      layouts={layouts}
      canSize={{
        width:
          solved !== null &&
          solved.columns[placeOf(state.layout, id)?.column ?? 0]?.main ===
            false,
        height:
          solved !== null &&
          solved.cells.filter(
            (cell) =>
              cell.column === placeOf(state.layout, id)?.column &&
              cell.state === "open",
          ).length > 1,
      }}
      onMove={() => startKeys(id)}
      onNudge={(axis, by) => nudge(id, axis, by)}
      onChange={(next, about, text) => change(next, about, text)}
      onClosed={() => props.onClosed(id)}
      onMaximize={(on) => maximize(id, on)}
    >
      {trigger}
    </PanelMenu>
  );
  const handle = (id: PanelId) => ({
    "data-handle": id,
    onPointerDown: (e: React.PointerEvent) => {
      // The menu opens on a click, so a press can become a drag.
      e.preventDefault();
      (e.currentTarget as HTMLElement).focus({ preventScroll: true });
      onPress(id, e);
    },
    onClickCapture: (e: React.MouseEvent) => {
      if (!pressed.current) return;
      pressed.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
    onKeyDown: (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "m" || e.key === "M") {
        e.preventDefault();
        startKeys(id);
      } else if (e.key === "Delete" && id !== "grid") {
        e.preventDefault();
        layouts.close(id);
        props.onClosed(id);
      }
    },
    onDoubleClick: () => maximize(id, true),
  });

  const expand = (id: PanelId): void => {
    wantsFocus.current = id;
    layouts.change(bringToFront(state.layout, id));
  };
  const place = moving?.place ?? null;
  return (
    <div
      ref={ref}
      className="st-work"
      data-form={form}
      data-editing={editing || undefined}
      data-moving={
        moving === null ? undefined : moving.pointer ? "drag" : "keys"
      }
      data-sizing={sizing?.line.kind}
      onKeyDown={onKeyDown}
    >
      <PanelRoot
        id="grid"
        rect={rects.get("grid")}
        top={top}
        lifted={moving?.id === "grid"}
      >
        <Board studio={studio} services={panelProps.services} form={form} />
      </PanelRoot>
      {PANELS.map(({ id, Component }) => (
        <PanelRoot
          key={id}
          id={id}
          rect={rects.get(id)}
          top={top}
          lifted={moving?.id === id}
        >
          {shown.current.has(id) && (
            <PanelBody Component={Component} {...panelProps} form={form} />
          )}
        </PanelRoot>
      ))}

      {phone && room !== null && (
        <PhoneTabs
          tabs={tabs}
          current={phoneTab}
          top={rects.get("grid")!.h}
          onSelect={props.onPhoneTab}
        />
      )}
      {phone && room !== null && phoneTab === "keyboard" && (
        <div
          className="st-phone-keys"
          style={{ top: rects.get("grid")!.h + PHONE_TABS }}
        >
          <Keyboard onKey={(key) => pressOnBoard(ref.current!, key)} />
        </div>
      )}

      {solved?.lines.map((line) => {
        const range = line.live ? rangeOf(state.layout, solved, line) : null;
        const of = line.kind === "column" ? solved.width : solved.height;
        const percent = (n: number): number => Math.round((100 * n) / of);
        const panel = range === null ? "" : panelTitle(range.panel);
        const style: CSSProperties =
          line.kind === "column"
            ? { left: Math.round(line.x), top, height: line.length }
            : {
                left: Math.round(line.x),
                top: Math.round(line.y + top),
                width: Math.round(line.length),
              };
        return (
          <div
            key={lineKey(line)}
            className="st-line"
            data-kind={line.kind}
            data-live={line.live || undefined}
            data-on={
              (sizing !== null && lineKey(sizing.line) === lineKey(line)) ||
              undefined
            }
            style={style}
            {...(range !== null && {
              role: "separator",
              tabIndex: 0,
              "aria-orientation":
                line.kind === "column" ? "vertical" : "horizontal",
              "aria-label":
                line.kind === "column"
                  ? words.widthOf({ panel })
                  : words.heightOf({ panel }),
              "aria-valuenow": percent(range.size),
              "aria-valuemin": percent(range.min),
              "aria-valuemax": percent(range.max),
              onPointerDown: (e: React.PointerEvent) => onLinePress(line, e),
              onDoubleClick: () => resetLine(line),
              onKeyDown: (e: KeyboardEvent) => onLineKey(line, e),
            })}
          />
        );
      })}
      {solved?.cells.map((cell) => (
        <CellChrome
          key={`${cell.column}-${cell.cell}-${cell.tabs[0]}`}
          cell={cell}
          top={top}
          tight={solved.columns[cell.column]!.tight}
          rightSide={
            cell.column > solved.columns.findIndex((column) => column.main)
          }
          handle={handle}
          menuFor={menuFor}
          onFront={(id) => {
            wantsFocus.current = id;
            layouts.front(id);
          }}
          onExpand={expand}
          onPressStrip={onPress}
        />
      ))}
      {state.maximized !== null && !phone && (
        <div className="st-restore">
          <Button
            variant="secondary"
            data-handle={state.maximized}
            onClick={() => {
              maximize(state.maximized!, false);
            }}
          >
            {words.restore}
          </Button>
        </div>
      )}

      {editing && top > 0 && (
        <div className="st-shelf">
          <span className="st-caps">{Copy.studio.layout.hidden}</span>
          <div className="st-shelf-chips">
            {PANELS.filter(({ id }) => placeOf(state.layout, id) === null).map(
              ({ id, title }) => (
                <button
                  key={id}
                  type="button"
                  className="st-chip"
                  aria-label={words.addNamed({ panel: title })}
                  {...handle(id)}
                  onDoubleClick={undefined}
                  onClick={() =>
                    change(
                      addPanel(state.layout, id, BOOK),
                      id,
                      Copy.studio.said.added({ panel: title }),
                    )
                  }
                >
                  <PlusIcon aria-hidden />
                  {title}
                </button>
              ),
            )}
            {PANELS.every(({ id }) => placeOf(state.layout, id) !== null) && (
              <span className="text-caption text-text-muted">
                {Copy.studio.layout.noneHidden}
              </span>
            )}
          </div>
          <span className="st-shelf-hint">{Copy.studio.layout.dragHint}</span>
        </div>
      )}

      {place !== null && (
        <div className="st-drop" style={at(place.rect, top)}>
          <span className="st-label">
            {placeInWords(place.target, panelTitle)}
          </span>
        </div>
      )}
      {moving?.pointer != null && (
        <div
          className="st-ghost"
          style={{
            transform: `translate(${moving.pointer.x + 14}px, ${moving.pointer.y + top + 16}px)`,
          }}
        >
          {panelTitle(moving.id)}
        </div>
      )}
      {moving !== null && moving.pointer === null && (
        <MoveWithKeys
          moving={moving}
          onPick={(next) => setMoving({ ...moving, place: next })}
          onEnd={endMove}
        />
      )}
      {sizing !== null && sizing.landed !== null && (
        <span
          className="st-label st-size-label"
          style={{
            left: Math.min(Math.max(sizing.pointer.x, 80), room!.width - 80),
            top: Math.max(sizing.pointer.y + top - 40, 8),
          }}
        >
          {
            {
              default: words.size.usual,
              equal: words.size.equal,
              gridFull: words.size.gridFull,
              collapse: words.size.collapse,
            }[sizing.landed]
          }
        </span>
      )}
    </div>
  );
}

/** Send a key from the phone's keys to the board, as if it had been typed there. */
function pressOnBoard(within: HTMLElement, key: string): void {
  const board = within.querySelector<HTMLElement>(`[${BOARD_KEYS}]`);
  board?.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
  );
}

function PanelRoot({
  id,
  rect,
  top,
  lifted,
  children,
}: {
  id: PanelId;
  rect: Rect | undefined;
  top: number;
  lifted: boolean;
  children: ReactNode;
}) {
  return (
    <section
      className="st-panel"
      data-panel={id}
      data-lifted={lifted || undefined}
      aria-label={panelTitle(id)}
      tabIndex={-1}
      hidden={rect === undefined}
      style={rect === undefined ? undefined : at(rect, top)}
    >
      {children}
    </section>
  );
}

/** A panel's own drawing, which a move or a size never runs again. */
const PanelBody = memo(function PanelBody({
  Component,
  ...props
}: PanelProps & Pick<PanelDefinition, "Component">) {
  return <Component {...props} />;
});

function CellChrome({
  cell,
  top,
  tight,
  rightSide,
  handle,
  menuFor,
  onFront,
  onExpand,
  onPressStrip,
}: {
  cell: SolvedCell;
  top: number;
  tight: boolean;
  rightSide: boolean;
  handle: (id: PanelId) => object;
  menuFor: (id: PanelId, trigger: ReactNode) => ReactNode;
  onFront: (id: PanelId) => void;
  onExpand: (id: PanelId) => void;
  onPressStrip: (id: PanelId, e: React.PointerEvent) => void;
}) {
  const names = cell.tabs.map(panelTitle).join(", ");
  if (cell.state === "rail")
    return (
      <div
        className="st-rail"
        data-side={rightSide ? "right" : "left"}
        style={at(cell, top)}
      >
        {cell.tabs.map((id) => (
          <button
            key={id}
            type="button"
            className="st-rail-name"
            data-handle={id}
            disabled={tight}
            title={tight ? words.tooNarrow : undefined}
            aria-label={words.expand({ panels: panelTitle(id) })}
            onClick={() => onExpand(id)}
          >
            {panelTitle(id)}
          </button>
        ))}
      </div>
    );
  if (cell.state === "collapsed")
    return (
      <button
        type="button"
        className="st-collapsed"
        data-handle={cell.on}
        style={at(cell, top)}
        aria-expanded={false}
        aria-label={words.expand({ panels: names })}
        onClick={() => onExpand(cell.on)}
      >
        {cell.tabs.map(panelTitle).join(" · ")}
      </button>
    );
  if (!cell.named)
    return (
      <div
        className="st-handle"
        style={{
          left: Math.round(cell.x + cell.w / 2),
          top: Math.round(cell.y + top),
        }}
      >
        {menuFor(
          cell.on,
          <button
            type="button"
            className="st-handle-grip"
            aria-label={words.handle({ panel: panelTitle(cell.on) })}
            {...handle(cell.on)}
          />,
        )}
      </div>
    );
  const step = (e: KeyboardEvent, from: PanelId): void => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (by === undefined || cell.tabs.length < 2) return;
    e.preventDefault();
    const i = cell.tabs.indexOf(from) + by + cell.tabs.length;
    onFront(cell.tabs[i % cell.tabs.length]!);
  };
  return (
    <div
      className="st-strip"
      style={{ ...at(cell, top), height: undefined }}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onPressStrip(cell.on, e);
      }}
    >
      <div role="tablist" aria-label={words.tabs} className="st-tabs">
        {cell.tabs.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            className="st-tab"
            aria-selected={id === cell.on}
            tabIndex={id === cell.on ? 0 : -1}
            title={cell.tabs.length > 1 ? panelTitle(id) : undefined}
            onClick={() => onFront(id)}
            onKeyDownCapture={(e) => step(e, id)}
            {...handle(id)}
          >
            {cell.tabs.length > 1 ? panelTab(id) : panelTitle(id)}
          </button>
        ))}
      </div>
      {menuFor(
        cell.on,
        <button
          type="button"
          className="st-more"
          aria-label={words.menu({ panel: panelTitle(cell.on) })}
        />,
      )}
    </div>
  );
}

function PhoneTabs({
  tabs,
  current,
  top,
  onSelect,
}: {
  tabs: readonly PanelId[];
  current: PhoneTab;
  top: number;
  onSelect: (tab: PhoneTab) => void;
}) {
  const all: readonly PhoneTab[] = ["keyboard", ...tabs];
  return (
    <div
      role="tablist"
      aria-label={Copy.studio.editor.tools}
      className="st-phone-tabs"
      style={{ top, height: PHONE_TABS }}
      onKeyDown={(e) => {
        const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (by === undefined) return;
        e.preventDefault();
        const next =
          all[(all.indexOf(current) + by + all.length) % all.length]!;
        onSelect(next);
        e.currentTarget
          .querySelector<HTMLElement>(`[data-tab="${next}"]`)
          ?.focus();
      }}
    >
      {all.map((tab) => (
        <button
          key={tab}
          type="button"
          role="tab"
          data-tab={tab}
          className="st-tab"
          aria-selected={tab === current}
          tabIndex={tab === current ? 0 : -1}
          onClick={() => onSelect(tab)}
        >
          {tab === "keyboard" ? Copy.studio.editor.keyboard : panelTab(tab)}
        </button>
      ))}
    </div>
  );
}

/** Moving a panel without dragging it: the same places, one press at a time. */
function MoveWithKeys({
  moving,
  onPick,
  onEnd,
}: {
  moving: Moving;
  onPick: (place: Place) => void;
  onEnd: (land: boolean) => void;
}) {
  const { places, place } = moving;
  const copy = Copy.studio.move;
  const i = places.indexOf(place!);
  const go = (to: number): void =>
    onPick(places[(to + places.length) % places.length]!);
  return (
    <div
      className="st-move"
      role="group"
      aria-label={copy.title({ panel: panelTitle(moving.id) })}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight" || e.key === "ArrowDown") go(i + 1);
        else if (e.key === "ArrowLeft" || e.key === "ArrowUp") go(i - 1);
        else if (e.key === "Home") go(0);
        else if (e.key === "End") go(places.length - 1);
        else if (e.key === "Escape") onEnd(false);
        else return;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <b>{copy.title({ panel: panelTitle(moving.id) })}</b>
      <span className="st-move-where" role="status">
        {copy.position({
          place: placeInWords(place!.target, panelTitle),
          n: i + 1,
          total: places.length,
        })}
      </span>
      <Button
        variant="secondary"
        size="lg"
        aria-label={copy.previous}
        onClick={() => go(i - 1)}
      >
        ←
      </Button>
      <Button
        variant="secondary"
        size="lg"
        aria-label={copy.next}
        onClick={() => go(i + 1)}
      >
        →
      </Button>
      <Button size="lg" autoFocus onClick={() => onEnd(true)}>
        {copy.here}
      </Button>
      <Button variant="ghost" size="lg" onClick={() => onEnd(false)}>
        {copy.cancel}
      </Button>
    </div>
  );
}
