// Why the TV's solve screen switched between Roll call and the open clues (SolveFrame.tsx), and
// whether it has said so in this room before. The first switch for each reason in a room gets a
// short line on the screen (SwitchToast.tsx); later ones for the same reason stay silent. What a TV
// has said is kept in localStorage per room, so a reload does not say it again. Pure: the storage
// is passed in.
import type { TvPhase } from "./phase";

/** The room went quiet; typing picked up again; a phone turned the open clues on, or off. */
export type SwitchReason = "quiet" | "typing" | "openOn" | "openOff";

const REASONS: readonly SwitchReason[] = [
  "quiet",
  "typing",
  "openOn",
  "openOff",
];

/** What the solve screen shows, and the two things that decide it. */
export interface SolveView {
  readonly phase: TvPhase;
  /** solveMode's answer: null outside the solve. */
  readonly mode: "roll" | "open" | null;
  /** The room's open clues option (PROTOCOL.md §9b). */
  readonly option: boolean;
}

/**
 * Why the screen went from `before` to `after`, or null when it did not switch between the roll and
 * the open clues, or switched for a reason the screen already says (a vote's proposal). The
 * option, when it is on, is the reason the clues came up, over any quiet.
 */
export function switchReason(
  before: SolveView | null,
  after: SolveView,
): SwitchReason | null {
  if (before === null || before.mode === null || after.mode === null)
    return null;
  if (before.mode === "roll" && after.mode === "open")
    return after.option ? "openOn" : after.phase === "stall" ? "quiet" : null;
  if (before.mode === "open" && after.mode === "roll") {
    if (before.option && !after.option) return "openOff";
    if (before.phase === "stall" && after.phase === "solving") return "typing";
  }
  return null;
}

/** Whether to say `reason` (only the first time in a room), and what the room has heard since. */
export function explain(
  said: ReadonlySet<SwitchReason>,
  reason: SwitchReason | null,
): { say: SwitchReason | null; said: ReadonlySet<SwitchReason> } {
  if (reason === null || said.has(reason)) return { say: null, said };
  return { say: reason, said: new Set([...said, reason]) };
}

export const SAID_KEY = "crossy.tv.explained";
/** The rooms a TV remembers, newest last; an older room's switches may be explained again. */
export const ROOMS_KEPT = 20;

interface Entry {
  readonly room: string;
  readonly said: readonly SwitchReason[];
}

function readAll(storage: Storage): Entry[] {
  try {
    const raw = storage.getItem(SAID_KEY);
    if (raw === null) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: Entry[] = [];
    for (const e of parsed as unknown[]) {
      if (typeof e !== "object" || e === null) continue;
      const { room, said } = e as Record<string, unknown>;
      if (typeof room !== "string" || !Array.isArray(said)) continue;
      out.push({
        room,
        said: REASONS.filter((r) => (said as unknown[]).includes(r)),
      });
    }
    return out;
  } catch {
    return [];
  }
}

/** The reasons this TV has already explained in `room`. */
export function readSaid(
  storage: Storage,
  room: string,
): ReadonlySet<SwitchReason> {
  return new Set(readAll(storage).find((e) => e.room === room)?.said ?? []);
}

/** Keep `said` as the reasons explained in `room`, which becomes the newest room kept. */
export function writeSaid(
  storage: Storage,
  room: string,
  said: ReadonlySet<SwitchReason>,
): void {
  const rest = readAll(storage).filter((e) => e.room !== room);
  const next = [...rest, { room, said: [...said] }].slice(-ROOMS_KEPT);
  try {
    storage.setItem(SAID_KEY, JSON.stringify(next));
  } catch {
    // A browser that refuses storage explains again after a reload; nothing else changes.
  }
}
