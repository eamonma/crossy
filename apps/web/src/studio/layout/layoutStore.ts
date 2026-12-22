// A person's layouts, kept on this device and apart from any puzzle (INV-S13). A preset never
// changes: the first move or size in one keeps the result as their version of it, for every
// puzzle, without asking. Reset layout puts the preset back, and Undo takes either back.
import type { LayoutControls, LayoutState, PanelId } from "../contracts";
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
import {
  FIRST_LAYOUT,
  PRESETS,
  RETIRED,
  asShipped,
  presetById,
} from "./presets";

export const LAYOUTS_KEY = "crossy-studio-layouts";
const STEPS = 50;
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
  /** A person's version of a preset, by preset. Absent means as it shipped. */
  yours: Record<string, Layout>;
  saved: SavedLayout[];
  /** The layout a new puzzle opens in. */
  home: string;
  /** The layout each puzzle was last used in. */
  perPuzzle: Record<string, string>;
}
/** What Undo puts back. */
type Undoable = Pick<Stored, "yours" | "saved"> & { current: string };

export interface DeskState extends LayoutState {
  readonly layout: Layout;
  readonly saved: readonly SavedLayout[];
  readonly home: string;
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
  setHome(id: string): void;
  undo(): void;
  redo(): void;
  /** The layout as it ships, or as another preset's, for a picture of it. */
  layoutFor(id: string): Layout;
}

export interface LayoutStoreDeps {
  puzzleId: string;
  /** The layout a puzzle opens in when nobody has chosen one for it. */
  first?: string;
  panels: PanelBook;
  /** Null when the browser refuses it. The layout then lasts until the page closes. */
  storage: Pick<Storage, "getItem" | "setItem"> | null;
  now: () => number;
  newId: () => string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Every preset as it opens, by id. */
type Shipped = ReadonlyMap<string, Layout>;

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
  const stored = isRecord(json) && json["v"] === 1 ? json : {};
  const yours: Record<string, Layout> = {};
  if (isRecord(stored["yours"]))
    for (const [id, layout] of shipped)
      if (stored["yours"][id] !== undefined)
        yours[id] = readLayout(stored["yours"][id], layout, panels);
  const saved: SavedLayout[] = [];
  if (Array.isArray(stored["saved"]))
    for (const one of stored["saved"] as unknown[]) {
      if (!isRecord(one)) continue;
      const { id, name, layout } = one;
      if (typeof id !== "string" || typeof name !== "string") continue;
      const from = isRecord(layout) ? String(layout["from"]) : "";
      const fallback = shipped.get(from) ?? shipped.get("fill")!;
      saved.push({
        id,
        name,
        layout: readLayout(layout, fallback, panels),
      });
    }
  const known = (id: unknown): id is string =>
    typeof id === "string" &&
    (presetById(id) !== undefined || saved.some((one) => one.id === id));
  /** A layout that was a preset once is the one that took its place. */
  const now = (id: unknown): unknown =>
    typeof id === "string" ? (RETIRED[id] ?? id) : id;
  const home = now(stored["home"]);
  return {
    v: 1,
    yours,
    saved,
    home: known(home) ? home : FIRST_LAYOUT,
    perPuzzle: isRecord(stored["perPuzzle"])
      ? Object.fromEntries(
          Object.entries(stored["perPuzzle"])
            .map(([puzzle, id]) => [puzzle, now(id)] as const)
            .filter((pair): pair is [string, string] => known(pair[1])),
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
  let current = stored.perPuzzle[puzzleId] ?? first ?? stored.home;
  let editing = false;
  let maximized: PanelId | null = null;
  type Step = { was: Undoable; is: Undoable; at: number; join?: string };
  let undoSteps: Step[] = [];
  let redoSteps: Step[] = [];

  const layoutFor = (id: string): Layout =>
    stored.saved.find((one) => one.id === id)?.layout ??
    stored.yours[id] ??
    shipped.get(id) ??
    shipped.get(FIRST_LAYOUT)!;
  const build = (): DeskState => {
    const layout = layoutFor(current);
    if (maximized !== null && placeOf(layout, maximized) === null)
      maximized = null;
    return {
      current,
      layout,
      panels: panelsIn(layout),
      changed: stored.yours[current] !== undefined,
      maximized,
      saved: stored.saved,
      home: stored.home,
      editing,
      undoAt: undoSteps.at(-1)?.at ?? null,
      redoAt: redoSteps.at(-1)?.at ?? null,
    };
  };
  let state = build();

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
    ].slice(-STEPS);
    redoSteps = [];
    tell();
  }

  /** This layout, changed: a person's version of a preset, or their own saved one. */
  function keep(layout: Layout): void {
    const own = stored.saved.some((one) => one.id === current);
    put((latest) => {
      if (own)
        return {
          saved: latest.saved.map((one) =>
            one.id === current ? { ...one, layout } : one,
          ),
        };
      const yours = { ...latest.yours, [current]: layout };
      // Moved back by hand to how it shipped is not changed.
      if (sameLayout(layout, shipped.get(current)!)) delete yours[current];
      return { yours };
    });
  }

  function change(next: Layout | null, options?: { join?: string }): boolean {
    if (next === null || sameLayout(next, state.layout)) return false;
    // A different tab in front is worth keeping, and not worth an undo step.
    if (shapeOf(next) === shapeOf(state.layout)) keep(next);
    else step(() => keep(next), options?.join);
    return true;
  }
  function restore(to: Undoable): void {
    current = to.current;
    put(() => ({ yours: to.yours, saved: to.saved }));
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
      if (id === current) return tell();
      current = id;
      put(() => ({}));
    },
    edit(on) {
      editing = on;
      maximized = null;
      tell();
    },
    reset() {
      if (stored.yours[current] === undefined) return;
      step(() =>
        put((latest) => {
          const yours = { ...latest.yours };
          delete yours[current];
          return { yours };
        }),
      );
    },
    saveAs(name) {
      const taken = [...PRESETS, ...stored.saved].some(
        (one) => one.name.trim() === name.trim(),
      );
      if (taken || name.trim() === "") return false;
      const { layout } = state;
      step(() => {
        const from = current;
        current = newId();
        put((latest) => {
          // The preset it grew from goes back to how it shipped.
          const yours = { ...latest.yours };
          delete yours[from];
          return {
            yours,
            saved: [
              ...latest.saved,
              { id: current, name: name.trim(), layout },
            ],
          };
        });
      });
      return true;
    },
    removeSaved(id) {
      const gone = stored.saved.find((one) => one.id === id);
      if (gone === undefined) return;
      step(() => {
        if (current === id) current = gone.layout.from;
        put((latest) => ({
          saved: latest.saved.filter((one) => one.id !== id),
          home: latest.home === id ? FIRST_LAYOUT : latest.home,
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
