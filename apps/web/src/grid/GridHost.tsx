// The host of every layered board (design/studio/GRID.md section 5): the one svg, the unit system and
// the pointer pipeline. It draws nothing and knows no feature. Its children are layers, painted in
// the order given. A tool turns gestures into the board's own intents; a board with no tool is a
// picture and adds no listeners.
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
import type { ReactNode } from "react";
import { HOLD_MS, IDLE, step } from "./gestures";
import type { Gesture, Input, PointerKind, Wants } from "./gestures";
import { createSource } from "./source";
import type { Source } from "./source";
import { scaleOf, squareAt, viewBoxOf } from "./units";
import type { Shape } from "./units";

/** What a board does with gestures. One is active at a time, and it alone gives a gesture meaning. */
export interface Tool<Intent> {
  readonly wants: Wants;
  on(gesture: Gesture): readonly Intent[];
}

/** What a layer may read from its host. */
export interface GridContextValue {
  readonly shape: Shape;
  /** The square under a mouse or a pen. */
  readonly hover: Source<number | null>;
  /** Screen pixels a unit: how large the grid is drawn. */
  readonly scale: Source<number>;
}

const GridContext = createContext<GridContextValue | null>(null);

export function useGrid(): GridContextValue {
  const grid = useContext(GridContext);
  if (grid === null) throw new Error("A grid layer must be inside a GridHost.");
  return grid;
}

/** Render this component again when the source, or what `select` makes of it, changes. */
export function useGridSource<T>(source: Source<T>): T;
export function useGridSource<T, U>(
  source: Source<T>,
  select: (value: T) => U,
): U;
export function useGridSource<T>(
  source: Source<T>,
  select: (value: T) => unknown = (value) => value,
): unknown {
  const read = () => select(source.read());
  return useSyncExternalStore(source.subscribe, read, read);
}

export interface GridHostProps<Intent> {
  shape: Shape;
  /** The picture's name for a screen reader. Null where an AccessGrid speaks for the picture. */
  label: string | null;
  tool?: Tool<Intent> | undefined;
  onIntent?: ((intent: Intent) => void) | undefined;
  className?: string;
  /** Layers. */
  children: ReactNode;
}

export function GridHost<Intent>({
  shape,
  label,
  tool,
  onIntent,
  className,
  children,
}: GridHostProps<Intent>) {
  const ref = useRef<SVGSVGElement>(null);
  const [hover] = useState(() => createSource<number | null>(null));
  // One pixel a unit until the svg is measured, which is before the first paint.
  const [scale] = useState(() => createSource(1));

  useLayoutEffect(() => {
    const svg = ref.current;
    if (svg === null) return;
    const measure = () => {
      const next = scaleOf(shape, svg.getBoundingClientRect());
      // A board in a closed panel has no size; it keeps the last one for when it opens.
      if (next > 0) scale.set(next);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(svg);
    return () => observer.disconnect();
  }, [shape, scale]);

  // The listeners outlive a render, so they read the current tool from here. They are added again
  // only when what the board wants changes, never because a tool was rebuilt.
  const live = useRef({ tool, onIntent });
  useLayoutEffect(() => {
    live.current = { tool, onIntent };
  });
  const wants = tool?.wants;
  const armed = wants === undefined ? "" : JSON.stringify(wants);

  useEffect(() => {
    const svg = ref.current;
    if (svg === null || armed === "") return;
    return listen(svg, shape, JSON.parse(armed) as Wants, (gesture) => {
      if (gesture.type === "hover") hover.set(gesture.hit?.square ?? null);
      const { tool, onIntent } = live.current;
      for (const intent of tool?.on(gesture) ?? []) onIntent?.(intent);
    });
  }, [shape, armed, hover]);

  const grid = useMemo(() => ({ shape, hover, scale }), [shape, hover, scale]);
  return (
    // ph-no-capture is the INV-6 belt, as on every board: letters on a grid converge on a solution,
    // so nothing under this node may ride an analytics event.
    <svg
      ref={ref}
      className={`board ph-no-capture${className === undefined ? "" : ` ${className}`}`}
      viewBox={viewBoxOf(shape)}
      {...(label === null
        ? { "aria-hidden": true }
        : { role: "img", "aria-label": label })}
    >
      <GridContext.Provider value={grid}>{children}</GridContext.Provider>
    </svg>
  );
}

/** Feed the svg's events through the pointer model. Returns the undo. */
function listen(
  svg: SVGSVGElement,
  shape: Shape,
  wants: Wants,
  report: (gesture: Gesture) => void,
): () => void {
  let state = IDLE;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastKind: PointerKind = "mouse";

  const stop = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const feed = (input: Input, e?: Event) => {
    const next = step(state, input, wants);
    state = next.state;
    if (next.timer !== undefined) stop();
    if (next.timer === "start")
      timer = setTimeout(() => {
        timer = null;
        feed({ type: "timer" });
      }, HOLD_MS);
    if (next.capture === true && state.press !== null)
      capture(svg, state.press.id);
    if (next.prevent === true) e?.preventDefault();
    next.out.forEach(report);
  };

  const point = (e: MouseEvent) => ({
    x: e.clientX,
    y: e.clientY,
    hit: squareAt(shape, svg.getBoundingClientRect(), e.clientX, e.clientY),
  });
  const kindOf = (type: string): PointerKind =>
    type === "touch" || type === "pen" ? type : "mouse";

  const undo: (() => void)[] = [stop];
  const on = <K extends keyof SVGElementEventMap>(
    type: K,
    handler: (e: SVGElementEventMap[K]) => void,
    options?: AddEventListenerOptions,
  ) => {
    svg.addEventListener(type, handler as EventListener, options);
    undo.push(() => svg.removeEventListener(type, handler as EventListener));
  };

  const presses = wants.tap || wants.hold !== false || wants.drag;
  if (presses) {
    on("pointerdown", (e) => {
      lastKind = kindOf(e.pointerType);
      const { pointerId: id, button, shiftKey: shift } = e;
      feed({ type: "down", id, kind: lastKind, button, shift, ...point(e) }, e);
    });
    on("pointerup", (e) => feed({ type: "up", id: e.pointerId }, e));
    on("pointercancel", (e) => feed({ type: "cancel", id: e.pointerId }, e));
  }
  if (presses || wants.hover)
    on("pointermove", (e) =>
      feed(
        {
          type: "move",
          id: e.pointerId,
          kind: kindOf(e.pointerType),
          ...point(e),
        },
        e,
      ),
    );
  if (wants.hover) on("pointerleave", () => feed({ type: "leave" }));
  if (wants.menu || wants.hold !== false)
    on("contextmenu", (e) => {
      // Safari and Firefox send a plain MouseEvent here, which does not say what pressed.
      const said = (e as Partial<PointerEvent>).pointerType;
      const kind = said ? kindOf(said) : lastKind;
      feed({ type: "menu", kind, ...point(e) }, e);
    });
  if (wants.drag)
    // Once a finger's press has rested, moving it is a drag: the page must not scroll under it.
    on(
      "touchmove",
      (e) => {
        const at = state.press?.at;
        if (at === "rested" || at === "dragging") e.preventDefault();
      },
      { passive: false },
    );
  return () => undo.forEach((off) => off());
}

function capture(svg: SVGSVGElement, pointerId: number): void {
  try {
    svg.setPointerCapture(pointerId);
  } catch {
    // The pointer has already gone, and its up or cancel is on its way.
  }
}
