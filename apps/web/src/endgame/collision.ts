// What the play does when a caption is due while the last is still being read: the collision
// rule, chosen at seams.ts. A port of the iOS pacing lab's (EndgamePacing, the clock's
// `Timeline`; design/post-game/PACING-OPTIONS.md on that branch). The clock (clock.ts) reads a
// rule's two parts; this file holds them, and the caption room's halves. Pure.
//
//   together   captions up at once before the next must wait: 1, or 2 (two at a time)
//   slows      a caption that must wait first slows the keystrokes before it, slow to quick,
//              none past OPEN_STEP; a hold left over is capped at HOLD_CAP (wall seconds) and
//              the read it waits for is cut by the rest (A's rule)
//
// One at a time with no slowing is the old rule: the board holds for the rest of the read.

export interface CollisionRule {
  readonly together: 1 | 2;
  readonly slows: boolean;
}

/** B+A (owner ruling 2026-12-13): a caption due while one other is read appears beside it, on
 * time, both rows lit, and the board keeps pace. A third waits for the older of the two by A. */
export const PAIR: CollisionRule = { together: 2, slows: true };

/** SLOT_GAP: between the caption room's two halves, in CSS px (iOS's 10 pt). */
export const SLOT_GAP = 10;

export interface Slot {
  readonly y: number;
  readonly height: number;
}

/** Caption slot `k` of a caption room `room` tall. One at a time, the whole room. Two at a time,
 * two fixed halves less half the gap each, 0 on top: every caption is set in its half for its
 * whole life, so none changes size mid-read (the clock's `slots` say which). */
export function slot(k: number, room: number, together: number): Slot {
  if (together <= 1) return { y: 0, height: room };
  const half = room / 2;
  return {
    y: k === 0 ? 0 : half + SLOT_GAP / 2,
    height: half - SLOT_GAP / 2,
  };
}
