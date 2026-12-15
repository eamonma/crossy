// The finish wake's beats, in ms from mount: he lifts, one eye opens, he looks and holds about seven
// seconds (the owner's "6 to 8", 2026-12-14), closes, settles. The same on a live finish and in
// the replay. iOS and Android carry the same numbers (FinishWakeBeats on each).
export type WakePhase = "enter" | "waking" | "look" | "close" | "leave";

/** When each phase begins; `enter` begins at 0. */
export const WAKE_BEATS: readonly (readonly [WakePhase, number])[] = [
  ["waking", 300],
  ["look", 720],
  ["close", 7300],
  ["leave", 7650],
];

/** When the layer unmounts. */
export const WAKE_DONE_MS = 7950;

export function wakePhaseAt(ms: number): WakePhase {
  let phase: WakePhase = "enter";
  for (const [p, start] of WAKE_BEATS) if (ms >= start) phase = p;
  return phase;
}
