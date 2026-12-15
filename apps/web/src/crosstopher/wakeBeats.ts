// The board wakes' beats, in ms from mount: he lifts, one eye opens, he looks, closes, settles.
// `finish` holds the look about seven seconds (the owner's "6 to 8", 2026-12-14), on the live
// finish and in the replay; `milestone` is the glance at half and three quarters, about a second.
// Pinned by vectors/crosstopher/wake-beats.json; iOS and Android carry the same numbers.
import type { ExprName } from "./rig";

export type WakePhase = "enter" | "waking" | "look" | "close" | "leave";
export type WakeKind = "finish" | "milestone";

interface Beats {
  /** When each phase begins; `enter` begins at 0. */
  readonly beats: readonly (readonly [WakePhase, number])[];
  /** When the layer unmounts. */
  readonly doneMs: number;
}

export const WAKE_BEATS: Record<WakeKind, Beats> = {
  finish: {
    beats: [
      ["waking", 300],
      ["look", 720],
      ["close", 7300],
      ["leave", 7650],
    ],
    doneMs: 7950,
  },
  milestone: {
    beats: [
      ["waking", 120],
      ["look", 300],
      ["close", 650],
      ["leave", 700],
    ],
    doneMs: 1000,
  },
};

/** When he lifts out of his cell. */
export const LIFT_AT_MS = 50;

/** The finish wake's end, for callers that only know that wake. */
export const WAKE_DONE_MS = WAKE_BEATS.finish.doneMs;

export function wakeDoneMs(kind: WakeKind = "finish"): number {
  return WAKE_BEATS[kind].doneMs;
}

export function wakePhaseAt(ms: number, kind: WakeKind = "finish"): WakePhase {
  let phase: WakePhase = "enter";
  for (const [p, start] of WAKE_BEATS[kind].beats) if (ms >= start) phase = p;
  return phase;
}

const EXPRESSION: Record<WakePhase, ExprName> = {
  enter: "asleep",
  waking: "waking",
  look: "watching",
  close: "asleep",
  leave: "asleep",
};

export function wakeExpression(phase: WakePhase): ExprName {
  return EXPRESSION[phase];
}

/** Whether he stands lifted out of his cell (tilted, his cell's frame showing). */
export function wakeLifted(ms: number, kind: WakeKind = "finish"): boolean {
  return (
    ms >= LIFT_AT_MS &&
    ms < wakeDoneMs(kind) &&
    wakePhaseAt(ms, kind) !== "leave"
  );
}
