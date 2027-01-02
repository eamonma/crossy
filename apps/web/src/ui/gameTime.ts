// The room's shared timer, derived only (DESIGN section 2, D15): it starts at the first fill
// event and freezes at the terminal instant, both server-timestamped. The client owns no clock.
// While the room is ongoing this is the live timer, wall time since the first fill, which never
// stops (DESIGN section 2). Once the room completes, the stats frozen at completion lead, and the
// headline is ACTIVE time with idle collapsed (D29; design/post-game/SITTINGS.md "Presentation"),
// so a room solved over two evenings reads its 32:49 of solving, the number the analysis and the
// other clients' facts sheets show, never the 20:33:11 the wall measured. Displayed with tabular
// numerals so the digits never jitter.
import { useEffect, useState } from "react";

/** Whole seconds between two ISO instants, floored, never negative. */
function secondsBetween(startIso: string, endMs: number): number {
  const start = Date.parse(startIso);
  if (Number.isNaN(start)) return 0;
  return Math.max(0, Math.floor((endMs - start) / 1000));
}

/** mm:ss, or h:mm:ss past an hour. */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number): string => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

/** The stats fields the headline reads (the protocol Stats, PROTOCOL §4): the wall-clock time
 * that always exists and the additive active time that may not (frozen pre-D29 rows). */
export interface SolveTimeStats {
  readonly solveTimeSeconds: number;
  readonly activeSolveSeconds?: number;
}

/**
 * The headline solve seconds (D29: active time is THE time): `activeSolveSeconds` when the stats
 * carry it, else the wall-clock `solveTimeSeconds` (stats frozen before sittings shipped are
 * never backfilled, PROTOCOL §4). A malformed active value falls back too, never a NaN headline.
 */
function headlineSolveSeconds(stats: SolveTimeStats): number {
  const active = stats.activeSolveSeconds;
  return typeof active === "number" && Number.isFinite(active)
    ? active
    : stats.solveTimeSeconds;
}

/** The wire facts the room clock reads: the board's three timestamps and its stats (PROTOCOL.md
 * section 4; stats are non-null only once completed). */
export interface RoomClockInputs {
  readonly firstFillAt: string | null;
  readonly completedAt: string | null;
  readonly abandonedAt: string | null;
  readonly stats: SolveTimeStats | null;
}

/**
 * The room clock's seconds at `nowMs`, one pure rule (the iOS and Android RoomFactsClock rule):
 *   - completed with stats: the headline solve seconds, active time first with the wall-clock
 *     fallback for stats frozen before sittings shipped (D29, PROTOCOL.md section 4);
 *   - before the first fill: 0;
 *   - terminal without stats (abandoned, or completed a beat before its stats land): frozen at
 *     the terminal instant;
 *   - ongoing: wall time since the first fill. The live timer never stops (DESIGN section 2), and
 *     the wire carries no active time before completion, so an ongoing second sitting reads the
 *     wall span until the room completes and the frozen active time takes over.
 */
export function roomClockSeconds(room: RoomClockInputs, nowMs: number): number {
  if (room.stats !== null) return headlineSolveSeconds(room.stats);
  if (room.firstFillAt === null) return 0;
  const end = room.completedAt ?? room.abandonedAt;
  return secondsBetween(
    room.firstFillAt,
    end === null ? nowMs : Date.parse(end),
  );
}

/** True while the room clock moves: a first fill has landed and the room is not terminal. */
export function roomClockTicks(room: RoomClockInputs): boolean {
  return (
    room.stats === null &&
    room.firstFillAt !== null &&
    room.completedAt === null &&
    room.abandonedAt === null
  );
}

/**
 * The room clock for render: `roomClockSeconds`, re-read once a second while the room is live.
 * Every client lands on the same frozen value once the room is terminal, regardless of when it
 * stopped ticking.
 */
export function useRoomClockSeconds(room: RoomClockInputs): number {
  const ticks = roomClockTicks(room);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!ticks) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [ticks]);

  return roomClockSeconds(room, now);
}
