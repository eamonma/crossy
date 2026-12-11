// Arithmetic on the solve clock (design/post-game/ENDGAME.md section 4). The clock is whole
// milliseconds, and a play log and a pick carry it as seconds, `ms / 1000`, unrounded. Any
// sum or difference of two such seconds is taken in milliseconds and divided once, so the
// result is again an exact `ms / 1000` and no float residue reaches the wire: 6.4 less 2.5 is
// 3.9, where the float subtraction gives 3.9000000000000004.

/** Seconds on the solve clock back to the whole milliseconds they were divided from. */
export function toMs(seconds: number): number {
  return Math.round(seconds * 1000);
}

/** The span from one time on the solve clock to a later one, in seconds. */
export function secondsBetween(fromSeconds: number, atSeconds: number): number {
  return (toMs(atSeconds) - toMs(fromSeconds)) / 1000;
}
