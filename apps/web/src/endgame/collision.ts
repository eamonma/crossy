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

/** The caption type's steps, largest first: fractions of its own size (endgame.css). */
export const CAPTION_STEPS = [1, 0.92, 0.84, 0.76, 0.68, 0.6] as const;
const SMALLEST = 0.6;

/** A headline's line at step 1, in CSS px: a phone's 20 px at 1.28, a desktop's (48rem and
 * up) 24 px at 1.25 (endgame.css `.ec-caption .pw-headline`). */
export const HEADLINE_LINE = { phone: 25.6, desktop: 30 } as const;

/** The one type step for every caption in a caption room whose halves are `half` px tall: the
 * largest at which a headline's line fits a half, else the smallest. Chosen from the room alone,
 * never from a caption, so two captions up at once are always one size. */
export function captionStep(half: number, desktop: boolean): number {
  const line = HEADLINE_LINE[desktop ? "desktop" : "phone"];
  return CAPTION_STEPS.find((s) => s * line <= half + 1e-9) ?? SMALLEST;
}

/** How many headline lines a half holds at the room's step: at least one. */
export function captionLines(half: number, desktop: boolean): number {
  const line = HEADLINE_LINE[desktop ? "desktop" : "phone"];
  return Math.max(1, Math.floor(half / (captionStep(half, desktop) * line)));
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
