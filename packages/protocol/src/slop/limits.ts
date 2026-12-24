// How many puzzles may be made and what may be spent on them (PROTOCOL.md section 12e, "How many
// puzzles"; design/slop/ARCHITECTURE.md section 1a). This is the one file to change when a limit does. The
// API and the maker both read it, and neither has a setting that says otherwise. Money is in US dollars.

const PUZZLE_USD = 1.5;
const MONTH_USD = 100;
/** How many puzzles a maker works on at once. */
const AT_ONCE = 2;

export const SLOP_LIMITS = {
  /** "In any 24 hours" is counted back from now, so nobody has to say whose midnight it is. */
  dayMs: 24 * 60 * 60_000,

  /** Puzzles for one person in a day. Enough for an evening with friends, and no way to fill a day. */
  puzzles: 3,
  /**
   * Asks of any kind for one person in a day. A failure is ours and takes no puzzle from them, but it has
   * cost money, and words can be typed to fail. Twice the puzzles is room for bad luck.
   */
  asks: 6,

  /**
   * Asks no maker has taken up. A whole puzzle has three minutes with its wait counted, so a longer line
   * would only be a line of asks that fail.
   */
  line: 10,
  atOnce: AT_ONCE,

  /**
   * The most one puzzle may use of the model, and what an ask that is running holds of the two below. The
   * dearest of twenty test puzzles used 0.44 and the middle ones 0.18 to 0.35. The rest is for a call that
   * dropped, which counts at the most it could have cost, about 0.37 for the model that writes.
   */
  puzzleUsd: PUZZLE_USD,
  /** Everybody together, in any 24 hours: some 25 puzzles. */
  dayUsd: 10,
  /** Everybody together, in a calendar month (UTC), as the provider's bill has it. */
  monthUsd: MONTH_USD,
  /**
   * Where the maker stops by itself, whatever the API let in. Over the month's limit by what a maker has in
   * its hands, so it cannot cut off a puzzle the API was right to take.
   */
  monthStopUsd: MONTH_USD + AT_ONCE * PUZZLE_USD,

  /**
   * A million tokens, for a call written down before calls had a price: the dearest on the provider's list
   * when this was written, with every token read counted as one written to the cache. Too much, on purpose.
   */
  unpricedUsd: { in: 12.5, out: 50 },
} as const;
