// Today's completion drawing on the endgame's board: the room's own bloom (CompletedMosaic,
// unchanged) draws in the board's place on a live finish, ink, then the sweep into full owner
// colour, then the held peak. At its settle beat it lifts off the endgame's board. Pure.
//
//   drawing   the bloom is on the board
//   lifting   it fades off the endgame's board (LIFT_MS)
//   gone      the endgame's board alone, for good

export type BloomPhase = "drawing" | "lifting" | "gone";

export type BloomEvent =
  /** The mosaic's beat: `settled` is true from its settle beat on. */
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
