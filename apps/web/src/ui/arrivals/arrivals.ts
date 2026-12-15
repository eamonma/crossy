// The arrival screens' rules, pure (docs/design/brand.md, 2026-12-14): the empty rooms list (the
// Quiet Alcove, him asleep beside the gold seat until a game starts) and a room or list that won't
// open (the Lost Plinth, him with no cell beside him, glancing about). His body never moves; these
// pick his expression, where his eyes rest and the gold beside him. Reduce Motion shows him still.
import type { ExprName } from "../../crosstopher/rig";
import type { LampState } from "../../crosstopher/stage";

/** What a screen asks of <Crosstopher>. */
export interface CrosstopherView {
  readonly expression: ExprName;
  readonly lamp: LampState;
  readonly followPointer: boolean;
  /** A gaze to hold, or null for his expression's own. */
  readonly gaze: readonly [number, number] | null;
}

/* ---- The empty rooms list ---- */

export type EmptyPhase = "sleeping" | "peeking" | "waking" | "awake";
export type EmptyEvent = "intent" | "blur" | "start" | "settled";

/** His eyes opening, before he settles on the gold. */
export const WAKE_BEAT_MS = 260;
/** Awake on the flaring gold, before New game opens. */
export const AWAKE_HOLD_MS = 260;

/** Where he looks once awake: the gold seat to his right. */
const AT_THE_GOLD: readonly [number, number] = [0.76, 0.06];

/**
 * Asleep at rest; one eye cracks open while New game is hovered or focused and closes when it is
 * left; a start opens his eyes and he settles awake on the gold. A start happens once. Under
 * Reduce Motion he never peeks, and a start lands him awake at once.
 */
export function nextEmptyPhase(
  phase: EmptyPhase,
  event: EmptyEvent,
  reduce: boolean,
): EmptyPhase {
  if (phase === "waking" || phase === "awake") {
    return event === "settled" && phase === "waking" ? "awake" : phase;
  }
  if (event === "start") return reduce ? "awake" : "waking";
  if (reduce) return phase;
  if (event === "intent" && phase === "sleeping") return "peeking";
  if (event === "blur" && phase === "peeking") return "sleeping";
  return phase;
}

export function alcoveView(
  phase: EmptyPhase,
  reduce: boolean,
): CrosstopherView {
  const expression: ExprName =
    phase === "sleeping"
      ? "asleep"
      : phase === "peeking"
        ? "peek"
        : phase === "waking"
          ? "waking"
          : "watching";
  return {
    expression,
    lamp: phase === "awake" ? "bright" : "on",
    followPointer: false,
    gaze: phase === "awake" && !reduce ? AT_THE_GOLD : null,
  };
}

/* ---- A room or list that won't open ---- */

export const LOST_KINDS = ["offline", "error", "notFound"] as const;
export type LostKind = (typeof LOST_KINDS)[number];

/** How long he holds each glance. */
export const LOST_BEAT_MS = 2800;

/** No way back in to retry is nothing there; otherwise the connection, or a failure that may pass. */
export function lostKind({
  retryable,
  offline,
}: {
  retryable: boolean;
  offline: boolean;
}): LostKind {
  if (!retryable) return "notFound";
  return offline ? "offline" : "error";
}

interface Look {
  readonly expression: ExprName;
  readonly gaze: readonly [number, number] | null;
}

/** The glances, in turn, while motion is allowed: at the empty slot, up and away, back again. */
const GLANCES: Record<LostKind, readonly Look[]> = {
  offline: [
    { expression: "worried", gaze: [0.52, -0.28] },
    { expression: "sleepy", gaze: [0.18, -0.45] },
    { expression: "worried", gaze: [-0.24, -0.18] },
  ],
  error: [
    { expression: "worried", gaze: [0.64, -0.1] },
    { expression: "away-down", gaze: null },
    { expression: "worried", gaze: [0.46, 0.14] },
  ],
  notFound: [
    { expression: "curious", gaze: [0.68, -0.04] },
    { expression: "thinking", gaze: null },
    { expression: "away", gaze: null },
    { expression: "worried", gaze: [0.54, -0.2] },
  ],
};

/** The one look each failure holds under Reduce Motion. */
const STILL: Record<LostKind, Look> = {
  offline: { expression: "worried", gaze: [0.48, -0.26] },
  error: { expression: "worried", gaze: [0.58, -0.12] },
  notFound: { expression: "thinking", gaze: null },
};

/** Toward the buttons below and to his right. */
const AT_THE_BUTTON: readonly [number, number] = [0.72, -0.05];

/**
 * Always no cell beside him (`gone`). With motion allowed he glances about a beat at a time and
 * perks up toward the buttons while one is hovered or focused; under Reduce Motion he holds one
 * look per failure.
 */
export function lostView({
  kind,
  beat,
  intent,
  reduce,
}: {
  kind: LostKind;
  beat: number;
  intent: boolean;
  reduce: boolean;
}): CrosstopherView {
  const look: Look = reduce
    ? STILL[kind]
    : intent
      ? { expression: "watching", gaze: AT_THE_BUTTON }
      : GLANCES[kind][Math.abs(beat) % GLANCES[kind].length]!;
  return {
    expression: look.expression,
    lamp: "gone",
    followPointer: false,
    gaze: look.gaze,
  };
}
