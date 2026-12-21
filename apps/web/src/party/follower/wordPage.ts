// The TV's page for a shown word (party/tv/ScreeningPage.tsx), read from the endgame through the
// follower folder, the TV's one door to it (party-tv-reads-the-endgame-stage-only). The page
// says what the phone's word view says: its rows, times and counts are the phone's own
// (ScreenPlayer.storyOf is EndgamePlayer.partsOf; storyLines.ts is the phone's text; goRows.ts
// draws each go's squares and steps a row back from the line on both), and one
// clock, the screening's, moves the lifted word, the rows and the tape together. Pure.
import { markedRow } from "../../endgame/goTap";
import type { Replay } from "../../endgame/goTap";
import type { PlayLog } from "../../endgame/playLog";
import type { StoryParts } from "../../endgame/player";
import { TapeLayout } from "../../endgame/wordStory";
import { SCREENING, frameAt } from "./wordScreening";
import type { Frame, FrameOptions, Screening } from "./wordScreening";

/** The tries as Story's replay names them: the word's own run, from the top. */
const WORD_RUN: Replay = { kind: "word", from: 0, t0: 0 };

export { clueLength, storyCounts, storyTimes } from "../../endgame/storyLines";
export { QUIET, inkAt, squareFaces } from "../../endgame/goRows";
export type { SquareFace } from "../../endgame/goRows";
export { clockDigits } from "../../endgame/sentences";
export type { StoryParts } from "../../endgame/player";
export type { Mark, StoryRow } from "../../endgame/wordStory";

/** Where a shown word stands `ms` after it was sent up. */
export interface WordMoment {
  readonly frame: Frame;
  /** The row whose go is playing; null before the first keystroke and once the word is held. */
  readonly row: number | null;
  /** Rows wholly played. */
  readonly played: number;
  /** The tape's playhead, in keystrokes (SteadyClock.head): past the count once the run is over. */
  readonly head: number;
  readonly held: boolean;
}

export function momentAt(
  parts: StoryParts,
  s: Screening,
  ms: number,
  o: FrameOptions,
): WordMoment {
  const frame = frameAt(s, ms, o);
  const held = frame.phase === "held";
  if (held)
    return {
      frame,
      row: null,
      played: parts.rows.length,
      head: s.keys.length + 1,
      held,
    };
  if (frame.phase !== "tries")
    return { frame, row: null, played: 0, head: 0, held };
  const start =
    (o.reduced === true || o.again === true ? 0 : SCREENING.openMs) +
    SCREENING.leadMs;
  const elapsed = Math.max(0, (ms - start) / 1000);
  // The tries are Story's word run from the top, so the row is the one Story marks: the go about
  // to play is marked before its first keystroke lands.
  const row = markedRow(WORD_RUN, frame.step, parts.rows, parts.story);
  return {
    frame,
    row,
    played: row ?? 0,
    head: s.clock.head(elapsed, 0),
    held,
  };
}

/** The tape at TV size. TapeLayout works in phone pixels (a 22 px pitch at most, a 3 px bar); the
 * TV lays it out at 8 px a unit, so a bar is at most 0.375 units, about 6 px at 1080p. */
const TAPE_PX = 8;

export interface TvTape {
  readonly ticks: readonly { readonly x: number; readonly w: number }[];
  readonly width: number;
  /** The playhead at a paced position, in units. */
  x(head: number): number;
}

export function tapeOf(
  parts: StoryParts,
  s: Screening,
  widthUnits: number,
): TvTape {
  const tape = new TapeLayout(
    parts.story,
    widthUnits * TAPE_PX,
    s.clock.beatRatio,
  );
  return {
    ticks: tape.ticks.map((t) => ({ x: t.x / TAPE_PX, w: t.width / TAPE_PX })),
    width: tape.width / TAPE_PX,
    x: (head) => tape.x(head) / TAPE_PX,
  };
}

/** How far back the plain replay's cast key looks: who typed in this much solve clock. */
export const LATELY_SECONDS = 30;

/** Everyone who typed in the `window` seconds of solve clock up to `second`. */
export function typedWithin(
  log: PlayLog,
  second: number,
  window: number = LATELY_SECONDS,
): Set<string> {
  const out = new Set<string>();
  for (const e of log.events)
    if (e.atSeconds <= second && e.atSeconds > second - window)
      out.add(e.userId);
  return out;
}
