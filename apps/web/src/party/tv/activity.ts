// Who is lit on the TV (owner ruling 2026-12-19, the activity glow): a person's face and word are
// at full while they typed or moved in the last minute, then rest, a faint outline and an unlit
// face. Replaces the rule that lit anyone the TV had ever seen write. The TV watches its own store:
// a letter landing by someone, or their cursor moving, is a moment of theirs. Pure: the clock
// arrives as data.
import type { Cursor } from "@crossy/protocol";

/** How long a person stays lit after their last letter or move. */
export const ACTIVE_MS = 60_000;

/** Each person's last moment of activity, ms on the wall clock. */
export type Activity = ReadonlyMap<string, number>;

export const NO_ACTIVITY: Activity = new Map();

/** Fold one moment of a person's in. The newest moment stands. */
export function noteActive(a: Activity, userId: string, at: number): Activity {
  const was = a.get(userId);
  if (was !== undefined && was >= at) return a;
  const next = new Map(a);
  next.set(userId, at);
  return next;
}

/** Who is lit at `now`: active within the last ACTIVE_MS. */
export function activeAt(a: Activity, now: number): ReadonlySet<string> {
  const out = new Set<string>();
  for (const [userId, at] of a) if (now - at < ACTIVE_MS) out.add(userId);
  return out;
}

/**
 * Whose cursor moved between two readings of the room's cursors: a new square or a new direction,
 * or a cursor that appeared. With no reading before (`null`), nobody moved: a TV that just opened
 * cannot tell when anyone last did.
 */
export function cursorMoves(
  before: ReadonlyMap<string, Cursor> | null,
  after: ReadonlyMap<string, Cursor>,
): string[] {
  if (before === null) return [];
  const moved: string[] = [];
  for (const [userId, c] of after) {
    const was = before.get(userId);
    if (
      was === undefined ||
      was.cell !== c.cell ||
      was.direction !== c.direction
    )
      moved.push(userId);
  }
  return moved;
}
