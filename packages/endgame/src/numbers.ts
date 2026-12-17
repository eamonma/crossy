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
 * - 3: two tiers. Full moments and one-line beats, the new kinds, spacing and a budget by the
 *   play's length (section 5.8). Every pick carries its `tier`. The stall, holdout, clash, run
 *   and decision candidates are version 2's, with the numbers below.
 *
 * A retune raises it. A stored room is never re-picked by a raise; that is a command the owner
 * runs on purpose.
 */
export const PICKER_VERSION = 3;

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
  /** MAX_PICKS: version 2's cap. Version 3 has the budget instead and does not read it. */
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

  // ---- Version 3 (section 5.8). Version 2's chooser reads none of these.

  /** BUDGET: how many picks a play holds, from its length in play seconds. */
  readonly budget: {
    /** BUDGET_RATE: play seconds a pick. */
    readonly secondsPer: number;
    /** BUDGET_LEAST and BUDGET_MOST: the budget is held between these. */
    readonly least: number;
    readonly most: number;
    /** The play's own numbers (ENDGAME-SURFACE.md 7.1): KEY_RATE, PLAY_FLOOR, PLAY_CEIL. */
    readonly keyRate: number;
    readonly playFloor: number;
    readonly playCeil: number;
  };
  /** FULL_PLACES: full moments in the middle, by the grid's squares. The finish and the break are extra. */
  readonly full: {
    readonly mini: number;
    readonly midi: number;
    readonly daily: number;
    /** A grid of this many squares or fewer is a mini; up to `midiSquares`, a midi. */
    readonly miniSquares: number;
    readonly midiSquares: number;
  };
  /** SPACING: keystrokes between two moments, or a share of the log if more. Two full moments, times `fullTimes`. */
  readonly spacing: {
    readonly keys: number;
    readonly share: number;
    readonly fullTimes: number;
  };
  /** END_ZONE: the last keystrokes, or play seconds if more, where nothing but the finish opens. */
  readonly endZone: {
    readonly keys: number;
    readonly playSeconds: number;
  };
  /** TROUBLE_MAX: full moments from the trouble group (wiped and back, the check). */
  readonly troubleMax: number;
  /** BEATS_PER_KIND: beats of one kind. Halfway, everyone in and ten to go have one each. */
  readonly beatsPerKind: number;

  /** The surge: the room's densest window. */
  readonly surge: {
    /** SURGE_WINDOW. */
    readonly windowSeconds: number;
    /** SURGE_FLOOR: placements by anyone in the window. */
    readonly floor: number;
    /** SURGE_SHARE: of the grid squares. */
    readonly share: number;
    /** SURGE_RATIO: times the room's middle window. */
    readonly ratio: number;
    /** SURGE_PEOPLE people, each placing SURGE_EACH in it. */
    readonly people: number;
    readonly each: number;
  };
  /** Many hands: a word whose owners are everyone who had placed a square. */
  readonly hands: {
    /** HANDS_MIN: squares in the word. */
    readonly min: number;
    /** HANDS_WINDOW: its first placement to its last. */
    readonly windowSeconds: number;
    /** HANDS_PEOPLE: people who had placed a square, for the everyone rule. */
    readonly people: number;
    /** HANDS_PAIR_SWITCHES: changes of owner along the word, in a room of two. */
    readonly pairSwitches: number;
  };
  /** Wiped and back: WIPED_MIN distinct squares in one go, right again under RESTORE_FLOOR. */
  readonly wiped: {
    readonly min: number;
  };
  /** Two at once: TWO_MIN squares in each word, TWO_SOLO_MIN in a game one person placed. */
  readonly twoAtOnce: {
    readonly min: number;
    readonly soloMin: number;
  };
  /** The long one: LONG_MIN squares. */
  readonly longOne: {
    readonly min: number;
  };
  /** Everyone in: EVERYONE_MIN people placed a square; on time inside EVERYONE_SHARE of the solve. */
  readonly everyoneIn: {
    readonly people: number;
    readonly share: number;
  };
  /** Halfway: a grid of HALFWAY_MIN squares or more. */
  readonly halfway: {
    readonly min: number;
  };
  /** Ten to go: TO_GO squares left, or TO_GO_SHARE of the grid if more. */
  readonly toGo: {
    readonly squares: number;
    readonly share: number;
  };
  /** The finish's two variants. */
  readonly finish: {
    /** TWO_HANDS: the last two placements, by two people, this close or closer. */
    readonly twoHandsSeconds: number;
    /** FOUND_AFTER: a full grid with a wrong square, solved this long after or more. */
    readonly foundAfterSeconds: number;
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
    floor: 8,
    ratio: 2,
    share: 0.05,
  },
  decision: {
    on: true,
  },
  budget: {
    secondsPer: 5.5,
    least: 3,
    most: 12,
    keyRate: 8,
    playFloor: 12,
    playCeil: 75,
  },
  full: {
    mini: 1,
    midi: 2,
    daily: 4,
    miniSquares: 50,
    midiSquares: 140,
  },
  spacing: {
    keys: 16,
    share: 0.04,
    fullTimes: 2,
  },
  endZone: {
    keys: 12,
    playSeconds: 4,
  },
  troubleMax: 2,
  beatsPerKind: 2,
  surge: {
    windowSeconds: BURST_WINDOW_MS / 1000,
    floor: 12,
    share: 0.06,
    ratio: 2,
    people: 2,
    each: 3,
  },
  hands: {
    min: 5,
    windowSeconds: 90,
    people: 3,
    pairSwitches: 2,
  },
  wiped: {
    min: 3,
  },
  twoAtOnce: {
    min: 5,
    soloMin: 7,
  },
  longOne: {
    min: 10,
  },
  everyoneIn: {
    people: 2,
    share: 0.25,
  },
  halfway: {
    min: 30,
  },
  toGo: {
    squares: 10,
    share: 0.05,
  },
  finish: {
    twoHandsSeconds: 1,
    foundAfterSeconds: 15,
  },
};

/**
 * Which rule chose a room's titles (ENDGAME.md section 5.9). Stored beside them in `game_picks`
 * and never sent: a device reads a title the same whatever chose it. A retune raises it; a room's
 * titles, like its picks, are chosen once and kept.
 */
export const TITLES_VERSION = 1;

/** The numbers the titles read beyond the picker's: section 5.9's table. */
export interface TitleNumbers {
  /** WORD_MIN: squares in a word for a whole word, a word started or a region opened. */
  readonly wordMin: number;
  /** IN_A_ROW_MIN: placements one after another, nobody else's between, for in a row. */
  readonly inARowMin: number;
  /** FIX_MIN: someone else's wrong squares put right, for fixed. */
  readonly fixMin: number;
  /** WROTE_OVER_MIN: distinct finished squares in one go of writing over, for wrote over. */
  readonly wroteOverMin: number;
  /**
   * BIG_SHARE: of the grid's squares, placed by one person, from which a region they took goes
   * ahead of a run and fixed in their list.
   */
  readonly bigShare: number;
  readonly region: {
    /** REGION_SIDE: rows and columns a grid needs before it has regions. */
    readonly minSide: number;
    /** REGION_MIN: squares a region needs to be taken. */
    readonly minSquares: number;
    /** REGION_SHARE: of a region's squares, placed by one person, to take it. */
    readonly share: number;
    /**
     * HOLDOUT_SHARE: of the grid's squares, at most this many still to go when a region's last
     * square went in, for closing it to count.
     */
    readonly holdoutShare: number;
  };
  readonly hands: {
    /** HANDS_PEOPLE: owners of one word for the hands. */
    readonly people: number;
    /** HANDS_SQUARES: squares in a word for the hands or a back and forth. */
    readonly squares: number;
    /** PAIR_SWITCHES: changes of owner along a word, for a back and forth in a room of two. */
    readonly pairSwitches: number;
  };
  /** SHARED_MAX: shared credits a game. */
  readonly sharedMax: number;
  readonly room: {
    /** BACK_MIN: distinct squares in a wipe for back in. */
    readonly backMin: number;
    /** BACK_SECONDS: all of them back within this, for back in. */
    readonly backSeconds: number;
    /** HUNT_SECONDS: from a full grid with a wrong square to the finish, for the hunt. */
    readonly huntSeconds: number;
    /** INTERMISSION_HOURS: a break this long or longer is the intermission. */
    readonly intermissionHours: number;
    /** DAY_HOURS: from this long the intermission is counted in days. */
    readonly dayHours: number;
  };
}

/** The shipped title numbers: section 5.9's table. */
export const TITLE_NUMBERS: TitleNumbers = {
  wordMin: 4,
  inARowMin: 5,
  fixMin: 3,
  wroteOverMin: 4,
  bigShare: 0.3,
  region: { minSide: 9, minSquares: 12, share: 0.6, holdoutShare: 0.1 },
  hands: { people: 3, squares: 5, pairSwitches: 3 },
  sharedMax: 2,
  room: {
    backMin: 5,
    backSeconds: 10,
    huntSeconds: 120,
    intermissionHours: 6,
    dayHours: 48,
  },
};
