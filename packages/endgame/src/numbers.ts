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
import type { PersonalityKind } from "./personality";
import type { TitleFamily, TitleKind } from "./title";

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
  /** Ten to go: TO_GO squares left, on every grid that can leave that many. */
  readonly toGo: {
    readonly squares: number;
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
  },
  finish: {
    twoHandsSeconds: 1,
    foundAfterSeconds: 15,
  },
};

/**
 * Which rule chose a room's titles (ENDGAME.md section 5.9). Stored beside them in `game_picks`
 * and never sent: a device reads a title the same whatever chose it. A retune raises it; a room's
 * titles, like its picks, are chosen once and kept. 2 is the catalogue of section 5.9: kinds by
 * family, bars set from real solves, up to five played rarest last.
 *
 * A kind and its facts are append-only: none is removed or redefined, so that titles kept by an older
 * version are still read (`readsTitles`).
 */
export const TITLES_VERSION = 2;

/** The first version whose titles were ever stored. Version 1's had another shape. */
const TITLES_FIRST_STORED = 2;

/**
 * Whether a build with the `running` version of the rules reads titles kept under `stored`: every one
 * since the first, up to its own. A newer build's may hold kinds this one does not know.
 */
export const readsTitles = (
  stored: number | undefined,
  running: number,
): boolean =>
  stored !== undefined && stored >= TITLES_FIRST_STORED && stored <= running;

/** The rules every kind shares (vectors/endgame/titles/kinds.json). */
export interface TitleRules {
  /** A grid with fewer playable squares earns nothing: a test room or a toy. */
  readonly minSquares: number;
  /**
   * Two of one person's placements closer than this were sent together, not typed: they never
   * join a sprinter's burst, and a headliner's answer holding them earns nothing.
   */
  readonly minKeyGapSeconds: number;
  /** The most titles a room plays, by the people who placed a square. */
  readonly caps: {
    readonly alone: number;
    readonly pair: number;
    readonly group: number;
    readonly crowd: number;
    /** Placers from which a room is a crowd. */
    readonly crowdFrom: number;
  };
}

export const TITLE_RULES: TitleRules = {
  minSquares: 20,
  minKeyGapSeconds: 0.05,
  caps: { alone: 2, pair: 3, group: 4, crowd: 5, crowdFrom: 6 },
};

/** One kind of the catalogue: its family, the story it tells and its floor (kinds.json). */
export interface TitleKindRow {
  readonly kind: TitleKind;
  readonly family: TitleFamily;
  /** Kinds that tell one moment share a story, and a room hears one of them. */
  readonly story: string | null;
  /** The least that makes the line worth saying. Seconds are seconds. */
  readonly floor: Readonly<Record<string, number>>;
}

/** The kinds that can play in the reveal, in the catalogue's order. */
export const TITLE_KINDS: readonly TitleKindRow[] = [
  {
    kind: "sprinter",
    family: "feat",
    story: null,
    floor: { count: 8, joinSeconds: 2.5 },
  },
  {
    kind: "headliner",
    family: "feat",
    story: null,
    floor: { length: 7, amongLongest: 6, withinSeconds: 30 },
  },
  {
    kind: "ice-breaker",
    family: "feat",
    story: "quiet",
    floor: { quietSeconds: 60, pauseSeconds: 300 },
  },
  {
    kind: "can-opener",
    family: "feat",
    story: "quiet",
    floor: {
      quietSeconds: 45,
      pauseSeconds: 300,
      followed: 5,
      followedWithinSeconds: 60,
    },
  },
  {
    kind: "saboteur",
    family: "feat",
    story: "wipe",
    floor: { count: 3, joinSeconds: 5 },
  },
  {
    kind: "proofreader",
    family: "feat",
    story: null,
    floor: {
      count: 3,
      joinSeconds: 20,
      stoodSeconds: 30,
      eraseThenTypeSeconds: 10,
    },
  },
  { kind: "referee", family: "feat", story: "check", floor: { marked: 1 } },
  {
    kind: "house-sitter",
    family: "feat",
    story: "sittings",
    floor: { count: 10 },
  },
  {
    kind: "bloodhound",
    family: "feat",
    story: "finish",
    floor: { huntSeconds: 60 },
  },
  {
    kind: "closer",
    family: "feat",
    story: "finish",
    floor: { heldSeconds: 20 },
  },
  {
    kind: "safecracker",
    family: "feat",
    story: null,
    floor: { tries: 4, withinSeconds: 90 },
  },
  {
    kind: "cavalry",
    family: "feat",
    story: null,
    floor: { afterShare: 0.5, count: 8 },
  },
  {
    kind: "seesaw",
    family: "pair",
    story: null,
    floor: { length: 4, handoffs: 3, withinSeconds: 90 },
  },
  {
    kind: "pillow-fight",
    family: "pair",
    story: null,
    floor: { switches: 3, joinSeconds: 60 },
  },
  { kind: "jinx", family: "pair", story: null, floor: { withinSeconds: 1 } },
  {
    kind: "potluck",
    family: "grid",
    story: "hands",
    floor: { people: 3, withinSeconds: 90 },
  },
  { kind: "hinge", family: "grid", story: null, floor: { length: 5 } },
  {
    kind: "dominoes",
    family: "grid",
    story: null,
    floor: { answers: 4, windowSeconds: 10 },
  },
  {
    kind: "all-hands",
    family: "room",
    story: "hands",
    floor: { people: 3, withinSeconds: 90 },
  },
  { kind: "hunt", family: "room", story: "finish", floor: { huntSeconds: 60 } },
  {
    kind: "second-wind",
    family: "room",
    story: "sittings",
    floor: { breakHours: 6 },
  },
  {
    kind: "slow-cooker",
    family: "room",
    story: "sittings",
    floor: { sittings: 3 },
  },
  { kind: "blitz", family: "room", story: "speed", floor: { squares: 141 } },
  {
    kind: "rush-hour",
    family: "room",
    story: "speed",
    floor: { count: 15, people: 3, windowSeconds: 60 },
  },
  {
    kind: "wave",
    family: "room",
    story: null,
    floor: { people: 4, peopleInRoomOfThree: 3, withinSeconds: 10 },
  },
  { kind: "slow-burn", family: "room", story: null, floor: { minutes: 45 } },
  { kind: "full-house", family: "room", story: null, floor: { people: 6 } },
  { kind: "veto", family: "room", story: "check", floor: {} },
];

/**
 * One kind's bar in a table (vectors/endgame/titles/bars.json). `bar` null: the floor alone
 * decides. `rate`: the share of the table's rooms at or over the bar, a qualifying moment's rarity
 * unless `cuts` makes it rarer. `cuts`: [share, the smallest measure that at most that share of
 * rooms reached].
 */
export interface TitleBar {
  readonly bar: number | null;
  readonly rate: number;
  readonly cuts: readonly (readonly [number, number])[];
}

/** The bars: tables of real solves, and the table each bucket reads (`<room>/<grid>`). */
export interface TitleBars {
  readonly tables: Readonly<
    Record<
      string,
      {
        readonly rooms: number;
        readonly kinds: Readonly<Record<string, TitleBar>>;
      }
    >
  >;
  readonly buckets: Readonly<Record<string, string>>;
}

/**
 * The shipped bars: 32 shared dailies on production, pooled, measured 2026-12-18 with the
 * bunching floor at 0.05 s (bars.json's provenance). Every bucket reads the one table until it
 * has rooms enough of its own; the blitz's floor keeps it to dailies meanwhile.
 */
export const TITLE_BARS: TitleBars = {
  tables: {
    "shared-dailies-2026-12-18": {
      rooms: 32,
      kinds: {
        sprinter: {
          bar: 9,
          rate: 0.1875,
          cuts: [
            [0.33, 9],
            [0.25, 9],
            [0.2, 9],
            [0.15, 13],
            [0.12, 14],
            [0.1, 14],
            [0.07, 14],
            [0.05, 18],
          ],
        },
        headliner: {
          bar: null,
          rate: 0.1875,
          cuts: [
            [0.33, 7.347],
            [0.25, 7.347],
            [0.2, 7.347],
            [0.15, 9.568],
            [0.12, 10.796],
            [0.1, 10.796],
            [0.07, 12.42],
            [0.05, 13.831],
          ],
        },
        "ice-breaker": {
          bar: 335.296,
          rate: 0.21875,
          cuts: [
            [0.33, 259.911],
            [0.25, 292.035],
            [0.2, 344.124],
            [0.15, 391.628],
            [0.12, 394.232],
            [0.1, 394.232],
            [0.07, 461.166],
            [0.05, 487.499],
          ],
        },
        "can-opener": {
          bar: 23,
          rate: 0.21875,
          cuts: [
            [0.33, 22],
            [0.25, 22],
            [0.2, 24],
            [0.15, 30],
            [0.12, 33],
            [0.1, 33],
            [0.07, 34],
            [0.05, 49],
          ],
        },
        saboteur: {
          bar: 4.791,
          rate: 0.1875,
          cuts: [
            [0.33, 4.562],
            [0.25, 4.562],
            [0.2, 4.791],
            [0.15, 4.871],
            [0.12, 5],
            [0.1, 5],
            [0.07, 6],
          ],
        },
        proofreader: {
          bar: 5,
          rate: 0.25,
          cuts: [
            [0.33, 4],
            [0.25, 5],
            [0.2, 6],
            [0.15, 6],
          ],
        },
        referee: {
          bar: 11,
          rate: 0.1875,
          cuts: [
            [0.33, 5],
            [0.25, 5],
            [0.2, 11],
            [0.15, 23],
            [0.12, 23],
            [0.1, 23],
            [0.07, 26],
            [0.05, 33],
          ],
        },
        "house-sitter": {
          bar: null,
          rate: 0.125,
          cuts: [
            [0.33, 15],
            [0.25, 15],
            [0.2, 15],
            [0.15, 15],
            [0.12, 18],
            [0.1, 18],
            [0.07, 20],
            [0.05, 63],
          ],
        },
        bloodhound: {
          bar: 103.291,
          rate: 0.1875,
          cuts: [
            [0.33, 72.097],
            [0.25, 72.097],
            [0.2, 103.291],
            [0.15, 162.092],
            [0.12, 228.696],
            [0.1, 228.696],
            [0.07, 341.095],
            [0.05, 989.86],
          ],
        },
        closer: {
          bar: null,
          rate: 0.0625,
          cuts: [
            [0.33, 26.234],
            [0.25, 26.234],
            [0.2, 26.234],
            [0.15, 26.234],
            [0.12, 26.234],
            [0.1, 26.234],
            [0.07, 26.234],
            [0.05, 29.84],
          ],
        },
        safecracker: {
          bar: 6,
          rate: 0.1875,
          cuts: [
            [0.33, 4],
            [0.25, 4],
            [0.2, 6],
            [0.15, 12],
            [0.12, 15],
            [0.1, 15],
            [0.07, 17],
            [0.05, 25],
          ],
        },
        cavalry: {
          bar: 27,
          rate: 0.1875,
          cuts: [
            [0.33, 16],
            [0.25, 24],
            [0.2, 27],
            [0.15, 41],
            [0.12, 44],
            [0.1, 44],
            [0.07, 65],
            [0.05, 69],
          ],
        },
        seesaw: {
          bar: 3,
          rate: 0.1875,
          cuts: [
            [0.33, 3],
            [0.25, 3],
            [0.2, 3],
            [0.15, 4],
            [0.12, 4],
            [0.1, 4],
          ],
        },
        "pillow-fight": {
          bar: 3,
          rate: 0.1875,
          cuts: [
            [0.33, 3],
            [0.25, 3],
            [0.2, 3],
            [0.15, 4],
            [0.12, 4],
            [0.1, 4],
            [0.07, 4],
            [0.05, 7],
          ],
        },
        jinx: {
          bar: 872,
          rate: 0.15625,
          cuts: [
            [0.33, 791],
            [0.25, 821],
            [0.2, 872],
            [0.15, 895],
            [0.12, 910],
            [0.1, 910],
            [0.07, 953],
            [0.05, 997],
          ],
        },
        potluck: {
          bar: null,
          rate: 0.125,
          cuts: [
            [0.33, 3.389],
            [0.25, 3.389],
            [0.2, 3.389],
            [0.15, 3.389],
            [0.12, 3.63],
            [0.1, 3.63],
            [0.07, 3.748],
            [0.05, 4.308],
          ],
        },
        hinge: {
          bar: 16,
          rate: 0.15625,
          cuts: [
            [0.33, 15],
            [0.25, 16],
            [0.2, 16],
            [0.15, 18],
            [0.12, 18],
            [0.1, 18],
            [0.07, 18],
            [0.05, 20],
          ],
        },
        dominoes: {
          bar: 6,
          rate: 0.21875,
          cuts: [
            [0.33, 6],
            [0.25, 6],
            [0.2, 7],
            [0.15, 7],
            [0.12, 7],
            [0.1, 7],
            [0.07, 7],
            [0.05, 8],
          ],
        },
        "all-hands": {
          bar: null,
          rate: 0.0625,
          cuts: [
            [0.33, 3.637],
            [0.25, 3.637],
            [0.2, 3.637],
            [0.15, 3.637],
            [0.12, 3.637],
            [0.1, 3.637],
            [0.07, 3.637],
            [0.05, 3.738],
          ],
        },
        hunt: {
          bar: 519.97,
          rate: 0.1875,
          cuts: [
            [0.33, 258.298],
            [0.25, 408.046],
            [0.2, 519.97],
            [0.15, 768.164],
            [0.12, 806.989],
            [0.1, 806.989],
            [0.07, 1217.509],
            [0.05, 2674.24],
          ],
        },
        "second-wind": {
          bar: null,
          rate: 0.09375,
          cuts: [
            [0.33, 8.144],
            [0.25, 8.144],
            [0.2, 8.144],
            [0.15, 8.144],
            [0.12, 8.144],
            [0.1, 8.144],
            [0.07, 9.54],
            [0.05, 77.977],
          ],
        },
        "slow-cooker": {
          bar: 4,
          rate: 0.1875,
          cuts: [
            [0.33, 3],
            [0.25, 3],
            [0.2, 4],
            [0.15, 7],
            [0.12, 7],
            [0.1, 7],
            [0.07, 9],
            [0.05, 9],
          ],
        },
        blitz: {
          bar: 13.67,
          rate: 0.15625,
          cuts: [
            [0.33, 10.768],
            [0.25, 11.702],
            [0.2, 12.818],
            [0.15, 14.92],
            [0.12, 17.233],
            [0.1, 17.233],
            [0.07, 19.741],
            [0.05, 29.911],
          ],
        },
        "rush-hour": {
          bar: 27,
          rate: 0.1875,
          cuts: [
            [0.33, 21],
            [0.25, 23],
            [0.2, 27],
            [0.15, 43],
            [0.12, 44],
            [0.1, 44],
            [0.07, 71],
            [0.05, 79],
          ],
        },
        wave: {
          bar: null,
          rate: 0.0625,
          cuts: [
            [0.33, 3],
            [0.25, 3],
            [0.2, 3],
            [0.15, 3],
            [0.12, 3],
            [0.1, 3],
            [0.07, 3],
          ],
        },
        "slow-burn": {
          bar: 69.469,
          rate: 0.15625,
          cuts: [
            [0.33, 48.479],
            [0.25, 48.79],
            [0.2, 63.336],
            [0.15, 73.59],
            [0.12, 93.86],
            [0.1, 93.86],
            [0.07, 105.598],
            [0.05, 145.88],
          ],
        },
        "full-house": {
          bar: null,
          rate: 0.1875,
          cuts: [
            [0.33, 6],
            [0.25, 6],
            [0.2, 6],
            [0.15, 7],
            [0.12, 7],
            [0.1, 7],
            [0.07, 7],
            [0.05, 8],
          ],
        },
        veto: {
          bar: null,
          rate: 0.0625,
          cuts: [
            [0.33, 1],
            [0.25, 1],
            [0.2, 1],
            [0.15, 1],
            [0.12, 1],
            [0.1, 1],
            [0.07, 1],
          ],
        },
      },
    },
  },
  buckets: {
    "solo/mini": "shared-dailies-2026-12-18",
    "solo/midi": "shared-dailies-2026-12-18",
    "solo/daily": "shared-dailies-2026-12-18",
    "pair/mini": "shared-dailies-2026-12-18",
    "pair/midi": "shared-dailies-2026-12-18",
    "pair/daily": "shared-dailies-2026-12-18",
    "group/mini": "shared-dailies-2026-12-18",
    "group/midi": "shared-dailies-2026-12-18",
    "group/daily": "shared-dailies-2026-12-18",
  },
};

/**
 * Which rules chose a room's personalities (PERSONALITIES.md). Stored beside them in `game_picks` and
 * never sent. A change to any rule raises it, and a room's personalities, once kept, are never chosen
 * again. A kind and its facts are append-only, so this build reads every version up to its own.
 */
export const PERSONALITIES_VERSION = 1;

/** One kind of personality: how many people meet it, and its rule's fixed numbers. */
export interface PersonalityRule {
  readonly kind: PersonalityKind;
  /** The share of people who meet it. A person takes the kind with the smallest. */
  readonly rate: number;
  /** The rule's numbers. A pair `[a, b]` is the share a over b, so a test of it stays exact. */
  readonly bar: Readonly<Record<string, number | readonly [number, number]>>;
}

/** The personalities' table (vectors/endgame/personalities/rules.json). */
export interface PersonalityRules {
  /** The squares a person needs before most rules read them. */
  readonly enough: number;
  /** Rare to common. The order breaks a tie, and the last is met by everyone. */
  readonly kinds: readonly PersonalityRule[];
}

/**
 * Rates from 186 people in finished games of two or more over 50 squares, 2026-12-25 (rules.json's
 * provenance). Steady-hand and regular are too rare there to tell apart; the steady hand goes first.
 */
export const PERSONALITY_RULES: PersonalityRules = {
  enough: 8,
  kinds: [
    { kind: "steady-hand", rate: 0.02, bar: {} },
    { kind: "regular", rate: 0.02, bar: { sittings: 2 } },
    { kind: "cameo", rate: 0.03, bar: { atMost: 3 } },
    {
      kind: "metronome",
      rate: 0.05,
      bar: { stretches: 10, squares: 50, share: [1, 20] },
    },
    { kind: "homebody", rate: 0.1, bar: { share: [3, 5] } },
    { kind: "workhorse", rate: 0.16, bar: { placers: 3 } },
    { kind: "late-bloomer", rate: 0.19, bar: { share: [1, 2], done: [2, 3] } },
    { kind: "early-bird", rate: 0.19, bar: { share: [1, 2], done: [1, 3] } },
    { kind: "opening-act", rate: 0.2, bar: { answers: 3, share: [1, 3] } },
    { kind: "wanderer", rate: 0.23, bar: { share: [1, 3] } },
    { kind: "meddler", rate: 0.25, bar: { answers: 3, share: [1, 3] } },
    {
      kind: "top-billing",
      rate: 0.32,
      bar: { answers: 2, length: 7, amongLongest: 6 },
    },
    { kind: "scribbler", rate: 0.38, bar: { lettersEach: 2 } },
    { kind: "all-rounder", rate: 1, bar: {} },
  ],
};
