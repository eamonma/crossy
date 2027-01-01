// What may be spent on puzzles (PROTOCOL.md section 12e, "How many puzzles"; design/slop/ARCHITECTURE.md
// section 1a). This is the one file to change when a limit on money does. The API and the maker both read
// it, and neither has a setting that says otherwise. Money is in US dollars. How many puzzles one account
// may have is the API's alone to know: apps/api/src/slop/allowance.ts.

const PUZZLE_USD = 1.5;
const MINUTE_MS = 60_000;
const MONTH_USD = 100;
/** How many puzzles a maker works on at once. */
const AT_ONCE = 2;

export const SLOP_LIMITS = {
  /** "In any 24 hours" is counted back from now, so nobody has to say whose midnight it is. */
  dayMs: 24 * 60 * 60_000,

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
  /**
   * The most the ending of one puzzle may use (design/slop/ARCHITECTURE.md section 2a). Four used 0.30, 0.46,
   * 0.49 and 0.70. A call that stages counts at 0.56 at the most, so there is room for one that dropped. After
   * that the first show stands, and nobody looks at it again.
   */
  endingUsd: 1.25,
  /** How long an ending has from when its puzzle became a game. The three calls took two to five minutes. */
  endingMs: 10 * MINUTE_MS,
  /** How many endings a maker works on beside its puzzles. Nearly all of the time is the model's. */
  endingsAtOnce: 2,

  /**
   * Everybody together, in any 24 hours: some 25 puzzles, or 12 with their endings. An ending is made of what
   * puzzles leave: one is staged only while there is room for every puzzle being made and for one more.
   */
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
