// What the board does when your clue names another clue (design/solve/SALIENCE.md): other people's
// marks and the stickers step back by half, and the entries it names come forward, for as long as
// you are on the clue. Two pure values, pinned by vectors/salience:
//
// - `decideSalience`: the board's facts in, the squares that stay forward out, or null for a board
//   at rest. It knows no room, store or view, so a small made-up board can run on it.
// - the clock: `tell` it what the board wants and when; `stageOf` says where the board stands. The
//   caller passes the time.
//
// The board paints it (CrosswordGrid's `salience`, styles.css). A call's duck (duck.ts) is separate
// and is not changed by any of this.

/** How much of its strength a layer that steps back gives up (Y9). */
export const STEP_BACK = 0.5;

/** How long an answer must stand before the board changes (Y12), and the two legs (Y13). Neither
 * leg is longer than the wait, so no leg is ever cut short by the next. */
export const WAIT_MS = 300;
export const STEP_MS = 200;
export const RETURN_MS = 250;

export interface BoardFacts {
  /** The setting (Y4). */
  readonly on: boolean;
  /** A live board in an ongoing game (Y3). */
  readonly live: boolean;
  /** The viewer's square and word, or null on a board drawn without a cursor (Y3). */
  readonly own: {
    readonly cell: number;
    readonly cells: readonly number[];
  } | null;
  /** The squares of the entries the viewer's clue names (D26). */
  readonly linked: ReadonlySet<number>;
  /** While a stepped-back board waits to come forward, the squares that were linked (Y14); null
   * at any other time. */
  readonly leaving: ReadonlySet<number> | null;
  /** How many other people's cursors the board draws. */
  readonly friends: number;
  /** The squares a call to the room is marking (Y6, Y17). */
  readonly called: ReadonlySet<number>;
}

/** Whether the rule is at work on this board at all (Y3, Y4). */
export const salienceApplies = (
  facts: Pick<BoardFacts, "on" | "live" | "own">,
): boolean => facts.on && facts.live && facts.own !== null;

/** Whether the board has something to make room for, and someone to make it from (Y2, Y5). */
export const wantsRoom = (
  facts: Pick<BoardFacts, "linked" | "friends">,
): boolean => facts.linked.size > 0 && facts.friends > 0;

/** The squares that stay forward on a board that has stepped back (Y6). */
export interface Salience {
  readonly cell: number;
  readonly own: ReadonlySet<number>;
  readonly asks: ReadonlySet<number>;
  readonly kept: ReadonlySet<number>;
}

const EMPTY: ReadonlySet<number> = new Set();

/** What a stepped-back board keeps forward, or null for a board at rest. */
export function decideSalience(facts: BoardFacts): Salience | null {
  if (!salienceApplies(facts) || facts.own === null) return null;
  const { linked, leaving, called, own } = facts;
  if (leaving === null && !wantsRoom(facts)) return null;
  return {
    cell: own.cell,
    own: new Set(own.cells),
    asks: called.size === 0 ? linked : new Set([...linked, ...called]),
    kept: leaving ?? EMPTY,
  };
}

/** A square's place on a stepped-back board: yours, asking for room, kept until the board comes
 * forward (Y14), or among the rest, whose marks step back. */
export type SquarePlace = "own" | "asks" | "kept" | "rest";

export function placeOf(salience: Salience, cell: number): SquarePlace {
  if (cell === salience.cell) return "own";
  if (salience.asks.has(cell)) return "asks";
  if (salience.own.has(cell)) return "own";
  return salience.kept.has(cell) ? "kept" : "rest";
}

/** How much a mark covering `cells` gives up: nothing when every one of them is forward (Y6). */
export const yieldOf = (
  salience: Salience,
  cells: readonly number[],
): number =>
  cells.every((cell) => placeOf(salience, cell) !== "rest") ? 0 : STEP_BACK;

/** Where the board stands: at rest, on the way back, stepped back, or on the way forward. */
export type Stage = "forward" | "stepping" | "back" | "returning";

export interface SalienceClock {
  readonly applies: boolean;
  readonly wants: boolean;
  /** When `wants` last changed. */
  readonly since: number;
  readonly back: boolean;
  /** When `back` last changed, or null at rest with no leg behind it (Y15). */
  readonly turnedAt: number | null;
}

export const REST: SalienceClock = {
  applies: false,
  wants: false,
  since: 0,
  back: false,
  turnedAt: null,
};

/** The clock at `now`, with an answer that has stood long enough taken (Y12). */
export function settled(clock: SalienceClock, now: number): SalienceClock {
  const { applies, wants, back, since } = clock;
  if (!applies || wants === back || now - since < WAIT_MS) return clock;
  return { ...clock, back: wants, turnedAt: since + WAIT_MS };
}

/** Tell the clock what the board wants. Saying the same thing again changes nothing. */
export function tell(
  clock: SalienceClock,
  told: { readonly applies: boolean; readonly wants: boolean },
  now: number,
): SalienceClock {
  const was = settled(clock, now);
  if (!told.applies) return was.applies ? { ...REST, since: now } : was;
  if (was.applies && was.wants === told.wants) return was;
  return { ...was, applies: true, wants: told.wants, since: now };
}

/** Where the board stands at `now`, since when, and when that next changes (null for never, until
 * the clock is told something new). Under reduced motion each leg is a cut (Y16). */
export function stageOf(
  clock: SalienceClock,
  now: number,
  reduced: boolean,
): {
  readonly stage: Stage;
  readonly since: number;
  readonly next: number | null;
} {
  const c = settled(clock, now);
  const turn = c.applies && c.wants !== c.back ? c.since + WAIT_MS : null;
  const from = c.turnedAt ?? c.since;
  const leg = reduced ? 0 : c.back ? STEP_MS : RETURN_MS;
  if (c.turnedAt !== null && now < c.turnedAt + leg) {
    const end = c.turnedAt + leg;
    return {
      stage: c.back ? "stepping" : "returning",
      since: from,
      next: turn === null ? end : Math.min(end, turn),
    };
  }
  return { stage: c.back ? "back" : "forward", since: from, next: turn };
}
