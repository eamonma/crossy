// The remembered placeholder count (docs/design/loading.md, rule 4): a list's loading skeleton
// draws as many items as the list held at its last resolution, clamped to one screen, so the
// loaded list lands where the placeholders already stood instead of a fixed guess. Client-local
// (localStorage, the `crossy:` namespace). Storage is a hint, never a dependency: absent,
// throwing, or junk storage degrades to the list's default, and a failed write costs only the
// memory.

/** The lists that remember their count. The rooms shelf remembers one count per section. */
export type SkeletonList =
  | "rooms-recent"
  | "rooms-live"
  | "rooms-solved"
  | "rooms-ended"
  | "puzzles"
  | "recents"
  | "crews"
  | "studio";

/** How a list's placeholder count is bounded: at most `cap`, `fallback` when nothing is known. */
export interface SkeletonCountPolicy {
  cap: number;
  fallback: number;
}

const KEY_PREFIX = "crossy:skeleton-count:";

/** A whole count as written by writeSkeletonCount; anything else is junk. */
const COUNT = /^\d+$/;

/** localStorage, or null when it is absent or throws on access (private mode, disabled storage). */
function safeStorage(): Storage | null {
  try {
    if (typeof globalThis.localStorage === "undefined") return null;
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

/** The placeholder count for `list`: the last known count clamped to `[0, cap]`, else the
 * default (clamped the same way). */
export function readSkeletonCount(
  list: SkeletonList,
  { cap, fallback }: SkeletonCountPolicy,
): number {
  const clamp = (n: number): number => Math.max(0, Math.min(cap, n));
  const storage = safeStorage();
  if (storage === null) return clamp(fallback);
  let raw: string | null;
  try {
    raw = storage.getItem(KEY_PREFIX + list);
  } catch {
    return clamp(fallback);
  }
  if (raw === null || !COUNT.test(raw)) return clamp(fallback);
  return clamp(Number(raw));
}

/** Remember how many items `list` resolved to (zero included). Called when the list is ready. */
export function writeSkeletonCount(list: SkeletonList, count: number): void {
  if (!Number.isInteger(count) || count < 0) return;
  const storage = safeStorage();
  if (storage === null) return;
  try {
    storage.setItem(KEY_PREFIX + list, String(count));
  } catch {
    // Quota or blocked storage: the next visit falls back to the default.
  }
}

/** The rooms shelf's shape: how many cards each of its sections holds, in shelf order. */
export interface RoomsShelf {
  live: number;
  solved: number;
  ended: number;
}

/** Room cards drawn while the shelf loads: at most two rows at the widest grid. */
export const ROOMS_SHELF_CAP = 8;

/** Nothing remembered: three live cards, no sections. */
const ROOMS_SHELF_DEFAULT: RoomsShelf = { live: 3, solved: 0, ended: 0 };

/** What the loading shelf draws: live first, then solved, then ended, at most `cap` cards in
 * all. A section left with zero cards draws nothing, its label included. */
export function planRoomsShelf(shape: RoomsShelf, cap: number): RoomsShelf {
  const live = Math.min(shape.live, cap);
  const solved = Math.min(shape.solved, cap - live);
  const ended = Math.min(shape.ended, cap - live - solved);
  return { live, solved, ended };
}

/** The remembered rooms shelf, planned to the cap. Each section degrades to its default alone,
 * so missing or junk storage reads as three live cards and no sections. */
export function readRoomsShelf(): RoomsShelf {
  const part = (list: SkeletonList, fallback: number): number =>
    readSkeletonCount(list, { cap: ROOMS_SHELF_CAP, fallback });
  return planRoomsShelf(
    {
      live: part("rooms-live", ROOMS_SHELF_DEFAULT.live),
      solved: part("rooms-solved", ROOMS_SHELF_DEFAULT.solved),
      ended: part("rooms-ended", ROOMS_SHELF_DEFAULT.ended),
    },
    ROOMS_SHELF_CAP,
  );
}

/** Remember the shelf's shape when the rooms list is ready (all zero included). */
export function writeRoomsShelf(shape: RoomsShelf): void {
  writeSkeletonCount("rooms-live", shape.live);
  writeSkeletonCount("rooms-solved", shape.solved);
  writeSkeletonCount("rooms-ended", shape.ended);
}
