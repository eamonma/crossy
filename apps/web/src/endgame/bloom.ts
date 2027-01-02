// The finish's bloom over the endgame's board (FinishBloom.tsx draws it): on a live finish it stands in the board's
// place while the colours sweep in and hold, and lifts off once they have let go. Pure.
//
//   drawing   the bloom is on the board
//   lifting   it fades off the endgame's board (LIFT_MS)
//   gone      the endgame's board alone, for good

export type BloomPhase = "drawing" | "lifting" | "gone";

export type BloomEvent =
  /** `settled` is true once its colours have let go. */
  | { kind: "beat"; settled: boolean }
  /** The person started something on the board: play, a word, a step. */
  | { kind: "board" }
  /** The lift has played out. */
  | { kind: "lifted" };

/** How long the bloom takes to lift off the endgame's board, ms. */
export const LIFT_MS = 360;

/** A finish seen live draws the bloom; a room opened finished never does. */
export function bloomStart(live: boolean, hasBloom: boolean): BloomPhase {
  return live && hasBloom ? "drawing" : "gone";
}

/** Whether the bloom plays in no one's colour (ENDGAME.md ruling 52): decided as it starts to draw,
 * from `quiet` (a live finish with a TV in the room), and held, so it never changes colour while it
 * plays. `held` is what was decided, null before the bloom draws. */
export function bloomPlain(
  held: boolean | null,
  drawing: boolean,
  quiet: boolean,
): boolean | null {
  if (held !== null) return held;
  return drawing ? quiet : null;
}

export function bloomStep(phase: BloomPhase, ev: BloomEvent): BloomPhase {
  switch (ev.kind) {
    case "beat":
      return phase === "drawing" && ev.settled ? "lifting" : phase;
    case "board":
      return phase === "drawing" ? "lifting" : phase;
    case "lifted":
      return phase === "lifting" ? "gone" : phase;
  }
}
