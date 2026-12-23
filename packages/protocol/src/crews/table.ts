// The table (PROTOCOL.md section 12d, "People and chairs"): whose chair comes after whose, where each is
// drawn, and who has been in longest. Pinned by vectors/crews/table.json.
import { at, compareIds, isSet } from "./order";

/** When somebody was asked, and when they came in. One of the two is set. */
export interface ChairFacts {
  readonly userId: string;
  /** Null for the maker, and for anyone who came in by the link without being asked. */
  readonly askedAt?: string | null;
  /** Null for someone who has not answered. */
  readonly joinedAt?: string | null;
}

/** The order the server sends people in: by when each chair was set, which an answer does not change. */
export function chairOrder<P extends ChairFacts>(people: readonly P[]): P[] {
  const set = (p: P): number => at((p.askedAt ?? p.joinedAt)!);
  return [...people].sort(
    (a, b) =>
      set(a) - set(b) ||
      // Making a crew writes the maker and the questions in one instant, and the maker is first.
      Number(isSet(a.askedAt)) - Number(isSet(b.askedAt)) ||
      compareIds(a.userId, b.userId),
  );
}

/** Who can remove people: whoever has been in longest. Null when nobody is in. */
export function longestIn<P extends ChairFacts>(
  people: readonly P[],
): P | null {
  const inside = people.filter((p) => isSet(p.joinedAt));
  inside.sort(
    (a, b) =>
      at(a.joinedAt!) - at(b.joinedAt!) || compareIds(a.userId, b.userId),
  );
  return inside[0] ?? null;
}

/** One chair: degrees clockwise from the head of the table, seen from above. The foot is 180. */
export interface Seat {
  readonly userId: string;
  readonly angle: number;
}

/**
 * Where each chair stands, going round from the foot. `you` sit at the foot of your own view of the
 * table. If you are not one of the people a chair is kept for you, set after the last; with no `you`,
 * signed out or at a full table, the first person is at the foot.
 */
export function tableSeats(
  people: readonly string[],
  you: string | null,
): Seat[] {
  const chairs =
    you === null || people.includes(you) ? people : [...people, you];
  const foot = you === null ? 0 : chairs.indexOf(you);
  return chairs.map((_, i) => ({
    userId: chairs[(foot + i) % chairs.length]!,
    angle: (180 + (360 * i) / chairs.length) % 360,
  }));
}
