// A word shown on the party TV (PROTOCOL.md section 9a, "Showing a word"; brand log 2026-12-15,
// Lifted), screened: its keystrokes cut by the endgame's own word detail (EndgamePlayer.partsOf,
// the call Story makes) and paced by Story's own Steady clock, the one the phones and the web play
// a word on (ENDGAME-SURFACE.md section 5, "Steady replay"), and what each square shows at each
// step. No time is on the wire: the TV is told a word and who showed it, and paces the rest itself.
// The rise and the lead before the tries are the TV's; the tries themselves are Story's to the
// keystroke, every one of them landed before the word holds.
// It lives with the follower because the TV reads the endgame only through this folder
// (party-tv-reads-the-endgame-stage-only). Pure.
//
// A square is drawn as the stage board draws it: a correct letter over a wash of the square's
// owner (the author of its first correct entry), a wrong one inside a ring in the typist's colour.
// An erasure shows its struck letter in the eraser's colour for a moment, as the word detail's
// row does.
import type { StoryParts } from "../../endgame/player";
import type { PlayLog } from "../../endgame/playLog";
import type { Keystroke } from "../../endgame/wire";
import type { SteadyClock, WordStory } from "../../endgame/wordStory";

/** The screening's numbers, in ms. The tries' pace is not here: it is Story's (STORY). */
export const SCREENING = {
  /** The word rising out of the board. Close sets it back down in `closeMs`. */
  openMs: 1400,
  closeMs: 900,
  /** What the paused board held in the word fades, so the story starts from empty. */
  leadMs: 600,
  /** Steps a struck letter stays before the square empties. */
  eraseLinger: 2,
} as const;

export type Face =
  | { k: "empty" }
  | {
      k: "letter";
      letter: string;
      correct: boolean;
      /** Whose colour it wears: the square's owner when right, the typist when wrong. */
      by: string;
      fresh: boolean;
    }
  | { k: "erased"; letter: string; by: string; fresh: boolean };

export interface Screening {
  readonly keys: readonly Keystroke[];
  readonly cells: readonly number[];
  readonly story: WordStory;
  /** Story's clock for the word, the phone's own. */
  readonly clock: SteadyClock;
  /** The tries' length, Story's replay of the word: from the first keystroke's step to the
   * closing step after the last. */
  readonly triesMs: number;
  /** Each square's owner: the author of its first correct entry. */
  readonly owners: readonly (string | null)[];
}

/** The parts of a word the screening reads: the phone's own Story (EndgamePlayer.partsOf, through
 * ScreenPlayer.storyOf), so the TV's tries, rows, counts and pace are the phone's to the keystroke. */
export type ScreenParts = Pick<StoryParts, "story" | "clock"> & {
  readonly word: Pick<StoryParts["word"], "cells">;
};

/** Pace a word's story on the clock it comes with, Story's. This cuts no story and sets no pace. */
export function screenWord(parts: ScreenParts): Screening {
  const { story, clock } = parts;
  const keys = story.keys;
  const cells = parts.word.cells;
  const owners = cells.map(
    (cell) => keys.find((e) => e.cell === cell && e.first)?.userId ?? null,
  );
  return {
    keys,
    cells,
    story,
    clock,
    // Story's replay runs to its end, whatever its length: a cut here would skip the last tries.
    triesMs: clock.duration(0) * 1000,
    owners,
  };
}

/** What each square shows once `step` keystrokes have landed. */
export function facesAt(s: Screening, step: number): Face[] {
  const n = Math.max(0, Math.min(step, s.keys.length));
  return s.cells.map((cell, square): Face => {
    let last = -1;
    for (let i = n - 1; i >= 0; i--)
      if ((s.keys[i] as Keystroke).cell === cell) {
        last = i;
        break;
      }
    if (last < 0) return { k: "empty" };
    const e = s.keys[last] as Keystroke;
    const fresh = last === n - 1;
    if (e.value !== null)
      return {
        k: "letter",
        letter: e.value,
        correct: e.correct,
        by: e.correct ? (s.owners[square] ?? e.userId) : e.userId,
        fresh,
      };
    if (n - 1 - last >= SCREENING.eraseLinger) return { k: "empty" };
    let before: Keystroke | null = null;
    for (let i = last - 1; i >= 0; i--)
      if ((s.keys[i] as Keystroke).cell === cell) {
        before = s.keys[i] as Keystroke;
        break;
      }
    if (before === null || before.value === null) return { k: "empty" };
    return { k: "erased", letter: before.value, by: e.userId, fresh };
  });
}

/** The owners of the word's squares, once each, in square order. */
export function ownersInOrder(s: Screening): string[] {
  const out: string[] = [];
  for (const o of s.owners) if (o !== null && !out.includes(o)) out.push(o);
  return out;
}

export interface Frame {
  phase: "opening" | "lead" | "tries" | "held";
  /** How far the word has left the board, 0 to 1, eased. */
  open: number;
  /** How far the paused board's letters have faded from the word, 0 to 1 (the lead). */
  clear: number;
  /** Keystrokes landed. */
  step: number;
}

export interface FrameOptions {
  reduced?: boolean;
  /** The same word sent again: it is already up, so the tries replay without the opening. */
  again?: boolean;
}

/** A soft ease out, the shape of something set down rather than thrown. */
export const easeOut = (t: number): number => {
  const x = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - x, 3);
};

function triesStart(o: FrameOptions): number {
  return (
    (o.reduced === true || o.again === true ? 0 : SCREENING.openMs) +
    SCREENING.leadMs
  );
}

/** The screening at `ms` after the word was sent. */
export function frameAt(s: Screening, ms: number, o: FrameOptions): Frame {
  const skipOpen = o.reduced === true || o.again === true;
  if (!skipOpen && ms < SCREENING.openMs)
    return {
      phase: "opening",
      open: easeOut(ms / SCREENING.openMs),
      clear: 0,
      step: 0,
    };
  const start = triesStart(o);
  if (ms < start) {
    const into = ms - (start - SCREENING.leadMs);
    return {
      phase: "lead",
      open: 1,
      clear: o.reduced === true ? 1 : easeOut(into / SCREENING.leadMs),
      step: 0,
    };
  }
  const elapsed = (ms - start) / 1000;
  if (ms - start >= s.triesMs)
    return { phase: "held", open: 1, clear: 1, step: s.keys.length };
  return {
    phase: "tries",
    open: 1,
    clear: 1,
    step: s.clock.stepAt(elapsed, 0),
  };
}

/** The first moment a wrong letter stands, a little after it lands: for the stills. */
export function firstWrongMs(s: Screening, o: FrameOptions): number | null {
  const i = s.keys.findIndex((e) => e.value !== null && !e.correct);
  if (i < 0) return null;
  const land = s.clock.lands(0)[i];
  if (land === undefined) return null;
  return triesStart(o) + land * 1000 + (s.clock.step * 1000) / 3;
}

/** Each of the word's squares as the board stands at position `pos`: what the paused board
 * holds before the screening clears it, and what it holds again once the word is closed. */
export function standingFaces(
  log: PlayLog,
  cells: readonly number[],
  pos: number,
): Face[] {
  const index = log.indexAt(pos);
  return cells.map((cell): Face => {
    const e = log.standing(cell, index);
    if (e === null || e.value === null) return { k: "empty" };
    return {
      k: "letter",
      letter: e.value,
      correct: e.correct,
      by: e.correct ? (log.ownerOf(cell) ?? e.userId) : e.userId,
      fresh: false,
    };
  });
}
