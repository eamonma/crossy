// Where this person has the clues, kept on this device: once for wide windows and once for upright
// ones, since a choice made on a desk is no guide to a tablet held up. One person's: nothing here is
// sent to anybody. A value that cannot be read is the page's own choice, and storage that fails
// costs only the keeping (as useNavPrefs).
//
// One store for the page, outside React, so a line dragged across the room redraws the frame and not
// the board.
import { useSyncExternalStore } from "react";
import { PLACES, SMALLEST } from "./layout";
import type { Ask, Place } from "./layout";

export type Hold = "wide" | "upright";
export interface Kept {
  /** Null is the page's own choice. */
  readonly place: Place | null;
  /** The board's share of its largest size, or null for the usual size. */
  readonly board: number | null;
  /** The clues are out of sight. Nothing else moves. */
  readonly hidden: boolean;
}
export type Layouts = Readonly<Record<Hold, Kept>>;

export const USUAL: Kept = { place: null, board: null, hidden: false };
export const LAYOUT_KEY = "crossy:solve-layout";

export const holdOf = (room: { width: number; height: number }): Hold =>
  room.height > room.width ? "upright" : "wide";

function readOne(raw: unknown): Kept {
  if (typeof raw !== "object" || raw === null) return USUAL;
  const { place, board, hidden } = raw as Record<string, unknown>;
  return {
    place: PLACES.find((p) => p === place) ?? null,
    board:
      typeof board === "number" && board >= SMALLEST && board < 1
        ? board
        : null,
    hidden: hidden === true,
  };
}

export function readLayouts(raw: string | null): Layouts {
  let value: unknown = null;
  try {
    value = raw === null ? null : JSON.parse(raw);
  } catch {
    // Not JSON: the page's own choice.
  }
  const held = (
    typeof value === "object" && value !== null ? value : {}
  ) as Record<string, unknown>;
  return { wide: readOne(held["wide"]), upright: readOne(held["upright"]) };
}

const load = (): Layouts => {
  try {
    return readLayouts(window.localStorage.getItem(LAYOUT_KEY));
  } catch {
    return readLayouts(null);
  }
};

let layouts: Layouts | null = null;
/** What the room on screen asked for last, for the pictures of each arrangement. Null when no room
 * is being solved on a screen wide enough to have a choice. */
let asked: Ask | null = null;
const listeners = new Set<() => void>();
const changed = (): void => listeners.forEach((listener) => listener());

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0 && typeof window !== "undefined")
    window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && typeof window !== "undefined")
      window.removeEventListener("storage", onStorage);
  };
}
/** Another tab changed the layout. */
function onStorage(e: StorageEvent): void {
  if (e.key !== LAYOUT_KEY && e.key !== null) return;
  layouts = null;
  changed();
}

export const layoutStore = {
  subscribe,
  get: (): Layouts => (layouts ??= load()),
  /** `keep` is false while a line is still being dragged. */
  set(hold: Hold, part: Partial<Kept>, keep = true): void {
    const now = layoutStore.get();
    layouts = { ...now, [hold]: { ...now[hold], ...part } };
    if (keep)
      try {
        window.localStorage.setItem(LAYOUT_KEY, JSON.stringify(layouts));
      } catch {
        // The choice still holds for this visit.
      }
    changed();
  },
  asked: (): Ask | null => asked,
  ask(next: Ask | null): void {
    if (asked === next) return;
    asked = next;
    changed();
  },
  /** For tests: forget what was read. */
  forget(): void {
    layouts = null;
    asked = null;
    changed();
  },
};

export const useLayouts = (): Layouts =>
  useSyncExternalStore(layoutStore.subscribe, layoutStore.get, layoutStore.get);
export const useAsked = (): Ask | null =>
  useSyncExternalStore(
    layoutStore.subscribe,
    layoutStore.asked,
    layoutStore.asked,
  );
