// The picker's version and its numbers, in one place (design/post-game/ENDGAME.md sections 5.7
// and 8).
//
// The numbers are passed to the functions that read them and never imported by those
// functions, so the vectors carry their own and a retune touches no vector. A unit test holds
// each number here to its row of section 5.7. Changing any of them changes which moments a new
// room gets, so it raises PICKER_VERSION; rooms already stored keep their picks.
//
// Each slot's numbers sit together, with its switch where it has one, so a slot can be dropped
// or shipped off by one edit here (ENDGAME.md section 11, questions 3 and 4).

import { BURST_WINDOW_MS } from "@crossy/engine";

/**
 * Which rule chose a room's picks. It is stored beside them (`game_picks.picker_version`) and
 * sent as `pickerVersion`.
 *
 * - 0: the opening and the finish only, facts of the log that no rule chose, computed on read
 *   and never stored (Wave 18.2).
 * - 1: the middle slots, the decision and the break, by the rule of section 5 with the numbers
 *   below (Wave 18.4). Its opening is the first placement, kind `first-square`.
 * - 2: version 1 with the opening on the game's first letter, right or wrong, kind
 *   `first-letter` (ruling 25). The numbers are unchanged.
 *
 * A retune raises it. A stored room is never re-picked by a raise; that is a command the owner
 * runs on purpose.
 */
export const PICKER_VERSION = 2;

/** The numbers the picker reads: section 5.7's table. Seconds are seconds, shares are fractions. */
export interface PickerNumbers {
  /** LEAD: how long before an instant pick its lead-in starts (section 5.4). */
  readonly leadSeconds: number;
  /** RUN_IN: how long before a stretch of typing (a run, a written-over go) its lead-in starts. */
  readonly runInSeconds: number;
  /** WINDOW: the consequence window after a pick, both ends included. Stored beside the picks. */
  readonly windowSeconds: number;
  /** CONSEQUENCE_MIN: placements for a stall's or a break's consequence to be stated. */
  readonly consequenceMin: number;
  /** CLEAR: a middle slot fills only when its top's measure is this many times its runner-up's. */
  readonly clear: number;
  /** APART: two candidates landing this close or closer are one moment. */
  readonly apartSeconds: number;
  /** MAX_PICKS: the cap. The opening and the finish are never dropped. */
  readonly maxPicks: number;

  readonly stall: {
    /** GAP_FLOOR: a gap is a candidate from here. */
    readonly gapFloorSeconds: number;
    /** GAP_RATIO: times its usual gap. */
    readonly gapRatio: number;
    /** GAP_SHARE: of the solve length. */
    readonly gapShare: number;
    /** DROUGHT_MIN_LETTERS: letters typed inside a stretch with no placement. */
    readonly droughtMinLetters: number;
  };

  /** The holdout. The owner reads its real sentences before version 1 is switched on (question 3). */
  readonly holdout: {
    /** Off: no wrong letter is a candidate, and the cut has seven slots. */
    readonly on: boolean;
    /** WRONG_FLOOR: a wrong letter is a candidate once it has stood this long. */
    readonly wrongFloorSeconds: number;
    /** WRONG_SHARE: of the solve length. */
    readonly wrongShare: number;
    /** PASSES_MIN: letters typed in the words through it while it stood. */
    readonly passesMin: number;
    /** PASS_AFTER: a pass starts this long after the wrong letter was typed. */
    readonly passAfterSeconds: number;
  };

  readonly clash: {
    /** OVERWRITE_MIN: keystrokes in one go of writing over. */
    readonly overwriteMin: number;
    /** OVERWRITE_JOIN: the most between two keystrokes of one go. */
    readonly overwriteJoinSeconds: number;
    /** RESTORE_FLOOR: under it "right again within", from it "stayed wrong for". */
    readonly restoreFloorSeconds: number;
    /** TRADE_MIN: switches between two people in one square. */
    readonly tradeMin: number;
    /** REWRITE_RATIO: times `writesPerSquare`, for `traded`. */
    readonly rewriteRatio: number;
  };

  readonly run: {
    /** RUN_WINDOW: the engine's BURST_WINDOW_MS. */
    readonly windowSeconds: number;
    /** RUN_FLOOR: placements by one person in the window. */
    readonly floor: number;
    /** RUN_RATIO: times `usualWindow`. */
    readonly ratio: number;
    /** RUN_SHARE: of the grid squares. */
    readonly share: number;
  };

  /**
   * The decision. Built as specified, untested on real games when version 1 was cut (question
   * 4). Off: checks and votes are read and none is a candidate.
   */
  readonly decision: {
    readonly on: boolean;
  };
}

/** The shipped numbers: section 5.7's table. */
export const PICKER_NUMBERS: PickerNumbers = {
  leadSeconds: 2.5,
  runInSeconds: 1,
  windowSeconds: 60,
  consequenceMin: 3,
  clear: 1.25,
  apartSeconds: 20,
  maxPicks: 7,
  stall: {
    gapFloorSeconds: 45,
    gapRatio: 5,
    gapShare: 0.03,
    droughtMinLetters: 5,
  },
  holdout: {
    on: true,
    wrongFloorSeconds: 60,
    wrongShare: 0.05,
    passesMin: 5,
    passAfterSeconds: 10,
  },
  clash: {
    overwriteMin: 2,
    overwriteJoinSeconds: 20,
    restoreFloorSeconds: 20,
    tradeMin: 3,
    rewriteRatio: 2.5,
  },
  run: {
    windowSeconds: BURST_WINDOW_MS / 1000,
    floor: 6,
    ratio: 2,
    share: 0.04,
  },
  decision: {
    on: true,
  },
};
