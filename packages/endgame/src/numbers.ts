// The picker's version and its numbers, in one place (design/post-game/ENDGAME.md sections
// 5.7 and 8).
//
// The numbers are provisional until the owner signs section 5.7's table. They are passed to
// the functions that read them and never imported by those functions, so the vectors carry
// their own and a retune touches no vector. A unit test holds each number here to its row of
// section 5.7.

/**
 * Which rule chose a room's picks. 0 is the opening and the finish only, which no rule
 * chose: they are facts of the log, computed on read. Wave 18.4 raises it to 1 with the
 * middle slots, and from then a retune raises it again.
 */
export const PICKER_VERSION = 0;

/**
 * The numbers the picker reads. This version reads one. Wave 18.4 adds the rest of section
 * 5.7's table here, beside it.
 */
export interface PickerNumbers {
  /** LEAD: how long before an instant pick its lead-in starts, in seconds (section 5.4). */
  readonly leadSeconds: number;
}

/** The shipped numbers (section 5.7). */
export const PICKER_NUMBERS: PickerNumbers = {
  leadSeconds: 2.5,
};
