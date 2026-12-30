// The last puzzle this browser has shown each account of each of its crews, so that those solved since are marked
// the next time. It never leaves the browser.
import { useEffect, useState } from "react";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const local = (): Store | undefined =>
  typeof localStorage === "undefined" ? undefined : localStorage;
const keyOf = (you: string): string => `crossy.crew.seen.${you}`;

/** When each crew's was solved, by crew. */
function read(you: string, store: Store | undefined): Record<string, unknown> {
  try {
    const kept = JSON.parse(store?.getItem(keyOf(you)) ?? "null") as unknown;
    return typeof kept === "object" && kept !== null && !Array.isArray(kept)
      ? (kept as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/** When the last one shown was solved, in milliseconds since 1970. Null for a crew that is new to this browser. */
export function lastSeen(
  you: string,
  crewId: string,
  store: Store | undefined = local(),
): number | null {
  const kept = read(you, store)[crewId];
  const at = typeof kept === "string" ? Date.parse(kept) : NaN;
  return Number.isNaN(at) ? null : at;
}
export function saw(
  you: string,
  crewId: string,
  completedAt: string,
  store: Store | undefined = local(),
): void {
  const was = lastSeen(you, crewId, store);
  if (was !== null && was >= Date.parse(completedAt)) return;
  try {
    store?.setItem(
      keyOf(you),
      JSON.stringify({ ...read(you, store), [crewId]: completedAt }),
    );
  } catch {
    // A browser that cannot remember marks nothing.
  }
}
/** The account is gone, and this with it. */
export function forgetSeen(
  you: string,
  store: Store | undefined = local(),
): void {
  try {
    store?.removeItem(keyOf(you));
  } catch {
    // There was nothing to forget.
  }
}

/** For a crew that has solved nothing: whatever it solves next is new. */
const NOTHING = new Date(0).toISOString();

/**
 * Since when a puzzle is new to this reader, for as long as they are on the page: what they had seen when they came.
 * Everything is seen on a first visit. Null until the page is read.
 */
export function useNewSince(
  you: string,
  crewId: string,
  /** When the crew's last one was solved, null for none, and undefined until that is known. */
  newest: string | null | undefined,
): number | null {
  const [since, setSince] = useState<{
    readonly crewId: string;
    readonly at: number;
  } | null>(null);
  const known = since?.crewId === crewId ? since.at : null;
  useEffect(() => {
    if (newest === undefined) return;
    const last = newest ?? NOTHING;
    if (known === null)
      setSince({ crewId, at: lastSeen(you, crewId) ?? Date.parse(last) });
    saw(you, crewId, last);
  }, [you, crewId, newest, known]);
  return known;
}
