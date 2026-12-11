// The remembered placeholder count (docs/design/loading.md, rule 4): a list's loading skeleton
// draws as many items as the list held at its last resolution, clamped to one screen, so the
// loaded list lands where the placeholders already stood instead of a fixed guess. Client-local
// (localStorage, the `crossy:` namespace). Storage is a hint, never a dependency: absent,
// throwing, or junk storage degrades to the list's default, and a failed write costs only the
// memory.

/** The lists that remember their count. */
export type SkeletonList = "rooms" | "puzzles" | "recents";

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
