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
import { StudioKeys } from "../board";
import { useStudio } from "../contracts";
import type {
  ActionRegistry,
  FrameSlots,
  KeyBinding,
  PanelDefinition,
  PanelId,
  PanelProps,
  PhoneTab,
  StudioAction,
  StudioBoardComponent,
  StudioBoardProps,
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
import { besideGrid } from "../layout/beside";
import type { LayoutStore } from "../layout/layoutStore";
import { placeInWords } from "../layout/moveWords";
import { nearest, placeAt, placesFor } from "../layout/moving";
import type { Place } from "../layout/moving";
import { phoneRoom } from "../layout/phoneRoom";
import { phoneTabs } from "../layout/presets";
import { dragLine, rangeOf, solve } from "../layout/solve";
import { standInFor } from "../layout/standIn";
import type { Desk, Landed, Line, Rect } from "../layout/solve";
import { Notice } from "../Notice";
import type { Says } from "@crossy/studio-desk";
import { BOOK, PANELS, panelTitle } from "../panels";
import { CellChrome } from "./CellChrome";
import { MoveWithKeys } from "./MoveWithKeys";
import type { Moving } from "./MoveWithKeys";
import { at, followPointer } from "./onDesk";
import { PanelMenu } from "./PanelMenu";
import { PhoneTabs } from "./PhoneTabs";
import { slide } from "./slide";
import { ToolSwitch } from "./ToolSwitch";

const words = Copy.studio.panel;
export const TABS = phoneTabs(BOOK);
/** A grid with less than this, in points, has all of it (motion.css, 600 inside its edges). */
const ROOM_KEPT = 640;
/** The row of hidden panels while a layout is being edited. */
const SHELF = 48;
/** A press becomes a drag after this much travel. */
const DRAG_AFTER = 6;

export interface WorkspaceProps {
  layouts: LayoutStore;
  Board: StudioBoardComponent;
  panelProps: Omit<PanelProps, "form" | "Foot">;
  slots: FrameSlots;
  /** The saved line's list is open, in the place of the list beside the grid. */
  savedList: boolean;
  onSavedListClose: () => void;
  form: "desktop" | "phone";
  phoneTab: PhoneTab;
  onPhoneTab: (tab: PhoneTab) => void;
  /** A phone's system keyboard is up for a field under the grid. */
  typing: boolean;
  /** Where commands about the room are added. */
  registry: ActionRegistry;
  /** Say something to a screen reader. */
  say: (text: string) => void;
  /** What is said at the foot of the grid. */
  says: Says;
  onClosed: (panel: PanelId) => void;
  /** What the grid also shows, and who opens its menu. */
  board: Omit<StudioBoardProps, "studio" | "services" | "form">;
  /** Drawn over the room. On a phone it goes in the place of the tab in front. */
  over: (front: Rect | null) => ReactNode;
  /** The Look step's tab on a phone, where there is one. */
  look?: { readonly open: boolean; readonly onOpen: () => void } | undefined;
  /** A step that has the whole room. Everything under it stays as it was, and nothing there is reached. */
  cover?: ReactNode;
  /** Whether it is there now. */
  covered: boolean;
}

/** A line being dragged: what the desk shows until it is let go. */
interface Sizing {
  line: Line;
  layout: Layout;
  landed: Landed;
  pointer: { x: number; y: number };
}

/** The grid's own element, which is what hears its keys. */
export const GRID = '[data-panel="grid"] [role="grid"]';
export const focusGrid = (within: ParentNode): void =>
  within.querySelector<HTMLElement>(GRID)?.focus({ preventScroll: true });
const focusFirst = (element: HTMLElement | null): void =>
  element?.focus({ preventScroll: true });
const lineKey = (line: Line): string =>
  line.kind === "column"
    ? `column-${line.after}`
    : `row-${line.column}-${line.after}`;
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
  const [message, setMessage] = useState<HTMLElement | null>(null);
  const phone = form === "phone";
  const editing = state.editing && !phone;
  const top = editing && state.maximized === null ? SHELF : 0;
  const hidden = PANELS.filter(({ id }) => placeOf(state.layout, id) === null);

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

  // For a replay, which speaks over the panels and gives them back.
  const [main, setMain] = useState<HTMLElement | null>(null);
  const [list, setList] = useState<HTMLElement | null>(null);
  const besides = useMemo(
    () =>
      solved === null ? null : besideGrid(solved, shape.cols / shape.rows),
    [solved, shape],
  );
  const beside = useMemo(() => ({ main, list }), [main, list]);

  const { phoneTab, typing } = props;
  const held = useMemo(
    () =>
      room === null || !phone
        ? null
        : phoneRoom({ ...room, shape, tab: phoneTab, typing }),
    [room, phone, shape, phoneTab, typing],
  );
  const { SavedList, ReviewFoot } = props.slots;
  const listed = props.savedList && SavedList !== undefined;
  const standIn = useMemo(
    () => (listed && solved !== null ? standInFor(solved) : null),
    [listed, solved],
  );
  const savedAt = standIn?.rect ?? (listed ? held?.front : undefined);
  const rects = useMemo<ReadonlyMap<PanelId, Rect>>(() => {
    if (solved !== null) {
      if (standIn === null) return solved.rects;
      const behind = new Set(
        solved.cells
          .filter(({ column }) => column === standIn.column)
          .map(({ on }) => on),
      );
      return new Map([...solved.rects].filter(([id]) => !behind.has(id)));
    }
    if (room === null || held === null) return new Map();
    // A phone: the grid, then the tabs, then the one in front.
    const found = new Map<PanelId, Rect>([["grid", held.grid]]);
    if (phoneTab !== "keyboard" && !listed) found.set(phoneTab, held.front);
    return found;
  }, [solved, standIn, listed, room, held, phoneTab]);

  // Another tab can give the grid more or less of the room: the tabs slide to their new place. The
  // system keyboard's own coming and going is useTyping's.
  const was = useRef({ grid: 0, tab: phoneTab });
  const gridHeight = held?.grid.h ?? 0;
  useLayoutEffect(() => {
    const { grid, tab } = was.current;
    was.current = { grid: gridHeight, tab: phoneTab };
    if (tab === phoneTab || grid === 0 || gridHeight === 0) return;
    const under = ref.current?.querySelectorAll(
      '.st-phone-tabs, .st-phone-keys, .st-panel:not([data-panel="grid"], [hidden])',
    );
    under?.forEach((part) => slide(part, grid - gridHeight));
  }, [ref, gridHeight, phoneTab]);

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
    if (drawn && ref.current !== null) focusGrid(ref.current);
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
  const finishMove = ({ id, place }: Moving, land: boolean): void => {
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
    followPointer(pointerId, {
      move,
      busy: () => live !== null,
      end(land) {
        const was = live;
        if (was === null) return;
        setMoving(null);
        finishMove(was, land);
      },
    });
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
      last = event;
      frame ||= requestAnimationFrame(step);
    };
    followPointer(pointerId, {
      move,
      busy: () => true,
      end(keep) {
        if (frame !== 0) {
          cancelAnimationFrame(frame);
          step();
        }
        if (keep && live !== null) layouts.change(live.layout);
        setSizing(null);
      },
    });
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
    if (e.defaultPrevented) return;
    if (phone) {
      // One panel at a time, so F6 goes between the grid and the tabs: Tab does not leave the grid.
      if (e.key !== "F6" || ref.current === null) return;
      e.preventDefault();
      const tab = ref.current.querySelector<HTMLElement>(
        '.st-phone-tabs [aria-selected="true"]',
      );
      if (document.activeElement?.matches(GRID)) tab?.focus();
      else focusGrid(ref.current);
      return;
    }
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
    if (next === "grid") focusGrid(within);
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
  const onDesk = solved?.cells.filter(
    ({ column }) => standIn === null || column !== standIn.column,
  );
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
      data-covered={props.covered || undefined}
      onKeyDown={onKeyDown}
    >
      <PanelRoot
        id="grid"
        rect={rects.get("grid")}
        top={top}
        lifted={moving?.id === "grid"}
      >
        <Board
          studio={studio}
          services={panelProps.services}
          form={form}
          strip={held?.strip ?? null}
          {...(phone ? { messageIn: message } : { beside })}
          {...props.board}
        />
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
            <PanelBody
              Component={Component}
              {...panelProps}
              form={form}
              {...(id === "problems" && ReviewFoot && { Foot: ReviewFoot })}
            />
          )}
        </PanelRoot>
      ))}

      {held !== null && held.tabs !== null && (
        <PhoneTabs
          tabs={TABS}
          current={phoneTab}
          at={held.tabs}
          look={props.look}
          onSelect={props.onPhoneTab}
        />
      )}
      {SavedList !== undefined && savedAt !== undefined && (
        <div
          className="st-panel st-saved-list"
          tabIndex={-1}
          // It opens from a press on the saved line, so the keyboard goes along.
          ref={focusFirst}
          style={at(savedAt, phone ? 0 : top)}
          onKeyDown={(e) => {
            if (e.key !== "Escape" || e.defaultPrevented) return;
            e.preventDefault();
            props.onSavedListClose();
          }}
        >
          <SavedList
            {...panelProps}
            form={form}
            onClose={props.onSavedListClose}
          />
        </div>
      )}
      {held !== null && phoneTab === "keyboard" && !listed && (
        <div className="st-phone-keys" style={at(held.front)}>
          <div className="st-phone-tools">
            <ToolSwitch studio={studio} />
          </div>
          <StudioKeys studio={studio} />
        </div>
      )}

      {held !== null && (
        <div
          ref={setMessage}
          className="st-phone-message"
          style={at(held.front)}
        />
      )}

      {besides?.main != null && (
        <div
          ref={setMain}
          className="st-beside"
          style={at(besides.main, top)}
        />
      )}
      {besides?.list != null && (
        <div
          ref={setList}
          className="st-beside"
          style={at(besides.list, top)}
        />
      )}

      {room !== null && props.over(held?.front ?? null)}
      {props.cover}

      <Notice
        says={props.says}
        under={phone ? "tabs" : "grid"}
        waits={moving !== null && moving.pointer === null}
        low={(rects.get("grid")?.h ?? Infinity) < ROOM_KEPT}
        style={footOf(held?.front ?? rects.get("grid"), phone ? 0 : top)}
      />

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
      {onDesk?.map((cell) => (
        <CellChrome
          key={`${cell.column}-${cell.cell}-${cell.tabs[0]}`}
          cell={cell}
          top={top}
          tight={solved!.columns[cell.column]!.tight}
          rightSide={
            cell.column > solved!.columns.findIndex((column) => column.main)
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
          {hidden.length > 0 && (
            <span className="st-bar-word flex-none text-ui font-medium text-text-muted">
              {Copy.studio.layout.hidden}
            </span>
          )}
          <div className="st-shelf-chips">
            {hidden.map(({ id, title }) => (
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
            ))}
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
          onEnd={(land) => {
            setMoving(null);
            finishMove(moving, land);
          }}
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

/** Where the foot of the grid is, or of the room while another panel has it all. */
const footOf = (rect: Rect | undefined, top: number) =>
  rect === undefined ? { inset: 0 } : at(rect, top);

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
