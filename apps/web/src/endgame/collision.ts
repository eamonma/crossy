// What the play does when a caption is due while the last is still being read: the collision
// rule. It is an open decision (iOS slows the keystrokes through its opening instead), so it is
// one function, chosen at seams.ts. Pure.

/** The play's knots, as a rule may read and bend them. Play seconds against board positions. */
export interface Knots {
  /** The first play second the board stands at position `p`. */
  uFirst(p: number): number;
  /** The last play second the board stands at position `p`. */
  uLast(p: number): number;
  /** Hold the board still at `p` for `d` play seconds; everything after moves later. Returns
   * the play second the hold starts. */
  hold(p: number, d: number): number;
}

/** A caption coming due. */
export interface Due {
  /** The caption's own position: the keystrokes landed once its moment has passed. */
  readonly pos: number;
  /** When it would arrive with nothing in its way, in play seconds. */
  readonly arrive: number;
  /** When the caption before it has been read. */
  readonly readEnd: number;
  /** The furthest position a caption has been shown at so far. */
  readonly reached: number;
}

export interface Arrival {
  readonly arrive: number;
  /** The board's hold the rule put in, if any. */
  readonly hold: { readonly u0: number; readonly u1: number } | null;
}

export type CollisionRule = (due: Due, knots: Knots) => Arrival;

/**
 * The web's rule: a caption due before the last has been read holds the board on the keystroke
 * before its own for the rest of that read, then arrives. The only automatic stop.
 */
export const holdTheBoard: CollisionRule = (due, knots) => {
  if (due.arrive >= due.readEnd - 1e-9)
    return { arrive: due.arrive, hold: null };
  const at = Math.max(due.reached, due.pos - 1);
  if (at < due.pos - 1e-9) {
    const d = due.readEnd - due.arrive;
    const from = knots.hold(at, d);
    return { arrive: knots.uFirst(due.pos), hold: { u0: from, u1: from + d } };
  }
  const from = knots.uLast(at);
  const d = due.readEnd - from;
  if (d <= 1e-9) return { arrive: due.readEnd, hold: null };
  knots.hold(at, d);
  return { arrive: due.readEnd, hold: { u0: from, u1: from + d } };
};
