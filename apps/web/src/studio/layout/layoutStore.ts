// A person's layouts, kept on this device and apart from any puzzle (INV-S13). A preset never
// changes: the first move or size in one keeps the result as their version of it, for every
// puzzle, without asking. Reset layout puts the preset back, and Undo takes either back.
//
// The four steps share one set of sizes (./sizes), kept beside a person's versions of them. The tab
// in front in a step is not kept: a step opens with its own in front.
import type {
  LayoutControls,
  LayoutState,
  PanelId,
  StepId,
} from "../contracts";
import { createListeners } from "../store/listeners";
import {
  addPanel,
  bringToFront,
  closePanel,
  placeOf,
  panelsIn,
  readLayout,
  sameLayout,
  shapeOf,
} from "./format";
import type { Layout, PanelBook } from "./format";
import { RETIRED, broughtToSteps, isRecord } from "./earlier";
import { PRESETS, asShipped, isStep, presetById } from "./presets";
import { readSizes, sizesAfter, withSizes } from "./sizes";
import type { StepSizes } from "./sizes";

export const LAYOUTS_KEY = "crossy-studio-layouts";
const UNDO_STEPS = 50;
/** Steps with the same key this close together are one: holding an arrow on a line. */
const JOIN_WITHIN_MS = 1000;

export interface SavedLayout {
  readonly id: string;
  readonly name: string;
  readonly layout: Layout;
}
/** What is stored, version 1. */
interface Stored {
  v: 1;
  /** A person's version of a preset, by preset. Absent means as it shipped. A step's has no sizes
   * of its own. */
  yours: Record<string, Layout>;
  /** What the steps share. Absent in a value from before they did (./earlier). */
  sizes: StepSizes;
  saved: SavedLayout[];
  /** The layout a person chose for new puzzles. Null: the first step with something left. */
  home: string | null;
  /** The layout each puzzle was last used in. */
  perPuzzle: Record<string, string>;
}
/** What Undo puts back. */
type Undoable = Pick<Stored, "yours" | "sizes" | "saved"> & {
  current: string;
};

export interface DeskState extends LayoutState {
  readonly layout: Layout;
  readonly saved: readonly SavedLayout[];
  /** The layout chosen for new puzzles, if one was. */
  readonly home: string | null;
  /** Every panel shows its name, to be moved, closed and added. */
  readonly editing: boolean;
  /** When the last change that can be undone, or redone, was made. */
  readonly undoAt: number | null;
  readonly redoAt: number | null;
}

export interface LayoutStore extends LayoutControls {
  read(): DeskState;
  /** Take a changed layout. Null, from a change that is not allowed, does nothing. */
  change(next: Layout | null, options?: { join?: string }): boolean;
  /** Bring a panel in front. Kept, but not something to undo. */
  front(panel: PanelId): void;
  edit(editing: boolean): void;
  /** Keep the present arrangement under a name. False when the name is taken. */
  saveAs(name: string): boolean;
  removeSaved(id: string): void;
  setHome(id: string | null): void;
  undo(): void;
  redo(): void;
  /** A layout as it opens. */
  layoutFor(id: string): Layout;
}

export interface LayoutStoreDeps {
  puzzleId: string;
  /** The step a puzzle opens on when nobody has chosen a layout for it. */
  first: StepId;
  panels: PanelBook;
  /** Null when the browser refuses it. The layout then lasts until the page closes. */
  storage: Pick<Storage, "getItem" | "setItem"> | null;
  now: () => number;
  newId: () => string;
}

/** Every preset as it opens, by id. */
type Shipped = ReadonlyMap<string, Layout>;

/** A person's version of a preset, or nothing when it is as it ships. */
function theirs(
  id: string,
  layout: Layout,
  shipped: Layout,
): Layout | undefined {
  if (!isStep(id)) return sameLayout(layout, shipped) ? undefined : layout;
  const bare = withSizes(layout, id, shipped, {});
  return shapeOf(bare) === shapeOf(shipped) ? undefined : bare;
}
/** Put a tab in front, opening nothing. */
function putInFront(layout: Layout, panels: readonly PanelId[]): Layout {
  const next = structuredClone(layout);
  for (const { cells } of next.cols)
    for (const cell of cells)
      cell.on = panels.findLast((id) => cell.tabs.includes(id)) ?? cell.on;
  return next;
}
const inFront = (layout: Layout): PanelId[] =>
  layout.cols.flatMap(({ cells }) => cells.map(({ on }) => on));

function readStored(
  raw: string | null,
  panels: PanelBook,
  shipped: Shipped,
): Stored {
  let json: unknown = null;
  try {
    json = JSON.parse(raw ?? "null");
  } catch {
    // Damaged: start again from the presets.
  }
  const stored = broughtToSteps(isRecord(json) && json["v"] === 1 ? json : {});
  const yours: Record<string, Layout> = {};
  if (isRecord(stored["yours"]))
    for (const [id, layout] of shipped) {
      const raw = stored["yours"][id];
      const read =
        raw === undefined
          ? undefined
          : theirs(id, readLayout(raw, layout, panels), layout);
      if (read !== undefined) yours[id] = read;
    }
  const saved: SavedLayout[] = [];
  if (Array.isArray(stored["saved"]))
    for (const one of stored["saved"] as unknown[]) {
      if (!isRecord(one)) continue;
      const { id, name, layout } = one;
      if (typeof id !== "string" || typeof name !== "string") continue;
      const was = isRecord(layout) ? String(layout["from"]) : "";
      const from = presetById(was)?.id ?? RETIRED[was] ?? "fill";
      saved.push({
        id,
        name,
        layout: {
          ...readLayout(layout, shipped.get(from)!, panels),
          from,
        },
      });
    }
  const known = (id: unknown): id is string =>
    typeof id === "string" &&
    (presetById(id) !== undefined || saved.some((one) => one.id === id));
  const { home } = stored;
  return {
    v: 1,
    yours,
    sizes: readSizes(stored["sizes"]),
    saved,
    home: known(home) ? home : null,
    perPuzzle: isRecord(stored["perPuzzle"])
      ? Object.fromEntries(
          Object.entries(stored["perPuzzle"]).filter(
            (pair): pair is [string, string] => known(pair[1]),
          ),
        )
      : {},
  };
}

export function createLayoutStore({
  puzzleId,
  first,
  panels,
  storage,
  now,
  newId,
}: LayoutStoreDeps): LayoutStore {
  const listeners = createListeners();
  const shipped: Shipped = new Map(
    PRESETS.map((preset) => [preset.id, asShipped(preset, panels)]),
  );
  /** False once the browser refuses to read or write: what is in hand is then all there is. */
  let keeping = storage !== null;
  const load = (): Stored => {
    let raw: string | null = null;
    try {
      raw = storage?.getItem(LAYOUTS_KEY) ?? null;
    } catch {
      keeping = false;
    }
    return readStored(raw, panels, shipped);
  };

  let stored = load();
  let current = stored.perPuzzle[puzzleId] ?? stored.home ?? first;
  /** The tabs brought forward in the step on screen, over the ones it opens with. */
  let fronts: readonly PanelId[] = [];
  let editing = false;
  let maximized: PanelId | null = null;
  type Step = { was: Undoable; is: Undoable; at: number; join?: string };
  let undoSteps: Step[] = [];
  let redoSteps: Step[] = [];

  const layoutFor = (id: string): Layout => {
    const own = stored.saved.find((one) => one.id === id)?.layout;
    if (own !== undefined) return own;
    const asIs = shipped.get(id) ?? shipped.get(first)!;
    const layout = stored.yours[id] ?? asIs;
    if (!isStep(id)) return layout;
    return putInFront(withSizes(layout, id, asIs, stored.sizes), inFront(asIs));
  };
  const isChanged = (): boolean =>
    stored.yours[current] !== undefined ||
    (isStep(current) && Object.keys(stored.sizes).length > 0);
  const build = (): DeskState => {
    const layout = putInFront(layoutFor(current), fronts);
    if (maximized !== null && placeOf(layout, maximized) === null)
      maximized = null;
    return {
      current,
      layout,
      panels: panelsIn(layout),
      changed: isChanged(),
      maximized,
      saved: stored.saved,
      home: stored.home,
      editing,
      undoAt: undoSteps.at(-1)?.at ?? null,
      redoAt: redoSteps.at(-1)?.at ?? null,
    };
  };
  let state = build();

  /** Open another layout. A step opens with its own tabs in front. */
  function goTo(id: string): void {
    if (id !== current) fronts = [];
    current = id;
  }
  /** Keep it, and tell everyone. Another tab may have kept something since: only what this change
   * is about is written over. */
  function put(change: (latest: Stored) => Partial<Stored>): void {
    const latest = keeping ? load() : stored;
    stored = { ...latest, ...change(latest) };
    stored.perPuzzle = { ...stored.perPuzzle, [puzzleId]: current };
    try {
      if (keeping) storage?.setItem(LAYOUTS_KEY, JSON.stringify(stored));
    } catch {
      // Full or refused: it still holds for as long as the page is open.
      keeping = false;
    }
    tell();
  }
  function tell(): void {
    state = build();
    listeners.tell();
  }
  const undoable = (): Undoable => ({
    yours: stored.yours,
    sizes: stored.sizes,
    saved: stored.saved,
    current,
  });
  function step(run: () => void, join?: string): void {
    const was = undoable();
    run();
    const at = now();
    const last = undoSteps.at(-1);
    const joins =
      join !== undefined &&
      last?.join === join &&
      at - last.at < JOIN_WITHIN_MS;
    undoSteps = [
      ...(joins ? undoSteps.slice(0, -1) : undoSteps),
      {
        was: joins ? last.was : was,
        is: undoable(),
        at,
        ...(join !== undefined && { join }),
      },
    ].slice(-UNDO_STEPS);
    redoSteps = [];
    tell();
  }

  /** This layout, changed: a person's version of a preset, or their own saved one. */
  function keep(layout: Layout): void {
    const was = state.layout;
    const own = stored.saved.some((one) => one.id === current);
    if (isStep(current)) fronts = inFront(layout);
    put((latest) => {
      if (own)
        return {
          saved: latest.saved.map((one) =>
            one.id === current ? { ...one, layout } : one,
          ),
        };
      const asIs = shipped.get(current)!;
      const yours = { ...latest.yours };
      // Moved back by hand to how it shipped is not changed.
      const version = theirs(current, layout, asIs);
      if (version === undefined) delete yours[current];
      else yours[current] = version;
      return {
        yours,
        ...(isStep(current) && {
          sizes: sizesAfter(was, layout, current, asIs, latest.sizes),
        }),
      };
    });
  }
  /** What putting a preset back leaves. A step's sizes go back in all four, which share them. */
  const without = (
    id: string,
    { yours, sizes }: Stored,
  ): Pick<Stored, "yours" | "sizes"> => ({
    yours: Object.fromEntries(
      Object.entries(yours).filter(([preset]) => preset !== id),
    ),
    sizes: isStep(id) ? {} : sizes,
  });

  function change(next: Layout | null, options?: { join?: string }): boolean {
    if (next === null || sameLayout(next, state.layout)) return false;
    // A different tab in front is worth keeping, and not worth an undo step.
    if (shapeOf(next) === shapeOf(state.layout)) keep(next);
    else step(() => keep(next), options?.join);
    return true;
  }
  function restore({ current: to, ...kept }: Undoable): void {
    goTo(to);
    put(() => kept);
  }

  return {
    read: () => state,
    subscribe: listeners.subscribe,
    change,
    layoutFor,
    front(panel) {
      if (maximized !== null) maximized = null;
      if (!change(bringToFront(state.layout, panel))) tell();
    },
    show(panel) {
      if (maximized !== null && maximized !== panel) maximized = null;
      const next =
        placeOf(state.layout, panel) === null
          ? addPanel(state.layout, panel, panels)
          : bringToFront(state.layout, panel);
      if (!change(next)) tell();
    },
    close: (panel) => void change(closePanel(state.layout, panel)),
    maximize(panel) {
      if (panel === maximized) return;
      maximized = panel;
      tell();
    },
    select(id) {
      maximized = null;
      fronts = [];
      if (id === current) return tell();
      goTo(id);
      put(() => ({}));
    },
    edit(on) {
      editing = on;
      maximized = null;
      tell();
    },
    reset() {
      if (isChanged()) step(() => put((latest) => without(current, latest)));
    },
    saveAs(name) {
      const taken = [...PRESETS, ...stored.saved].some(
        (one) => one.name.trim() === name.trim(),
      );
      if (taken || name.trim() === "") return false;
      const { layout } = state;
      step(() => {
        const from = current;
        goTo(newId());
        put((latest) => ({
          // The preset it grew from goes back to how it shipped.
          ...without(from, latest),
          saved: [...latest.saved, { id: current, name: name.trim(), layout }],
        }));
      });
      return true;
    },
    removeSaved(id) {
      const gone = stored.saved.find((one) => one.id === id);
      if (gone === undefined) return;
      step(() => {
        if (current === id) goTo(gone.layout.from);
        put((latest) => ({
          saved: latest.saved.filter((one) => one.id !== id),
          home: latest.home === id ? null : latest.home,
        }));
      });
    },
    setHome: (id) => put(() => ({ home: id })),
    undo() {
      const last = undoSteps.at(-1);
      if (last === undefined) return;
      undoSteps = undoSteps.slice(0, -1);
      redoSteps = [...redoSteps, last];
      restore(last.was);
    },
    redo() {
      const next = redoSteps.at(-1);
      if (next === undefined) return;
      redoSteps = redoSteps.slice(0, -1);
      undoSteps = [...undoSteps, next];
      restore(next.is);
    },
  };
}
