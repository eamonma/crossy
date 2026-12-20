// PROTOTYPE (tv-story): throwaway, imported by nothing in production.
//
// One source of truth: the word's facts are the phone's own StoryParts (EndgamePlayer.partsOf, the
// call Story makes), and the TV's pacing runs on that same WordStory. Promoting this means the
// ScreenPlayer door gains `storyOf(word)` delegating to its player's `partsOf`, `screenWord` takes
// the parts instead of cutting its own WordStory, and EndgameColumn's `storyTimes`/`storyCounts`
// move to a shared pure module. Here they are copied, word for word.
import { Copy } from "@crossy/copy/web";
import type { Clue } from "../../domain/types";
import { EndgamePlayer } from "../../endgame/player";
import type { StoryParts } from "../../endgame/player";
import { buildPlayLog } from "../../endgame/playLog";
import { clockDigits } from "../../endgame/sentences";
import { SteadyClock, TapeLayout, rowAtStep } from "../../endgame/wordStory";
import { SCREENING, frameAt } from "../../party/follower/wordScreening";
import type { Frame, Screening } from "../../party/follower/wordScreening";
import { createScreenPlayer } from "../../party/follower/screen";
import type { ScreenPlayer } from "../../party/follower/screen";
import type { ProtoRoom } from "./room";

export interface Players {
  /** The TV's own replay player, as useScreening builds it. */
  readonly screen: ScreenPlayer;
  /** The endgame's player on the same room: the phone's `partsOf`. */
  readonly endgame: EndgamePlayer;
}

export function players(room: ProtoRoom, reduced: boolean): Players {
  const members = room.members.map((m) => ({
    userId: m.userId,
    name: m.name,
    color: m.color,
  }));
  const screen = createScreenPlayer({
    play: { keystrokes: room.keystrokes, picks: room.picks, titles: [] },
    puzzle: room.puzzle,
    members,
    reduceMotion: reduced,
  });
  const endgame = new EndgamePlayer(
    {
      puzzle: room.puzzle,
      members,
      log: buildPlayLog(room.keystrokes),
      finished: room.keystrokes.rows,
      picks: room.picks,
      words: [...room.puzzle.acrossClues, ...room.puzzle.downClues],
      initialClue: null,
    },
    true,
    () => false,
  );
  return { screen, endgame };
}

/** The screening on the phone's parts: screenWord, given the story instead of cutting one. */
export function screeningOf(parts: StoryParts): Screening {
  const story = parts.story;
  const keys = story.keys;
  const cells = parts.word.cells;
  const clock = new SteadyClock(
    story,
    SCREENING.step,
    SCREENING.beat,
    SCREENING.cap,
  );
  return {
    keys,
    cells,
    story,
    clock,
    triesMs: Math.min(clock.duration(0), SCREENING.cap) * 1000,
    owners: cells.map(
      (cell) => keys.find((e) => e.cell === cell && e.first)?.userId ?? null,
    ),
  };
}

/** EndgameColumn's `storyTimes`, verbatim. */
export function storyTimes(parts: StoryParts): string[] {
  const s = parts.story;
  const out: string[] = [];
  if (s.firstAt !== null)
    out.push(Copy.endgame.word.firstLetter({ time: clockDigits(s.firstAt) }));
  if (s.finishedAt !== null)
    out.push(Copy.endgame.word.finishedAt({ time: clockDigits(s.finishedAt) }));
  if (s.changedAfterFinish && s.lastAt !== null)
    out.push(Copy.endgame.word.lastChange({ time: clockDigits(s.lastAt) }));
  return out;
}

/** EndgameColumn's `storyCounts`, verbatim. */
export function storyCounts(parts: StoryParts): string {
  return [
    Copy.endgame.word.squares({ count: parts.word.cells.length }),
    Copy.endgame.word.typed({ count: parts.story.typed }),
    Copy.endgame.word.people({ count: parts.story.people }),
  ].join(" · ");
}

/** Where a word view stands `ms` after the show: the lift's frame, the row the playhead is in,
 * and the tape's playhead as a position in keystrokes. */
export interface Moment {
  readonly frame: Frame;
  /** The row in the go now playing; null before the first keystroke or once held. */
  readonly row: number | null;
  /** Rows wholly played. */
  readonly played: number;
  /** Clock position for the tape (`SteadyClock.head`). */
  readonly head: number;
  readonly held: boolean;
}

export function momentAt(
  parts: StoryParts,
  s: Screening,
  ms: number,
  o: { reduced: boolean; again: boolean },
): Moment {
  const frame = frameAt(s, ms, o);
  const start =
    (o.reduced || o.again ? 0 : SCREENING.openMs) + SCREENING.leadMs;
  const held = frame.phase === "held";
  const elapsed = Math.max(0, (ms - start) / 1000);
  const head = held
    ? s.keys.length + 1
    : frame.phase === "tries"
      ? s.clock.head(elapsed, 0)
      : 0;
  const row = held ? null : rowAtStep(parts.rows, parts.story, frame.step);
  const played = held || row === null ? (held ? parts.rows.length : 0) : row;
  return { frame, row, played, head, held };
}

/** The tape in TV units. TapeLayout works in phone pixels (a 22 px pitch at most, a 3 px bar);
 * the TV lays it out at 8 px a unit, so a bar is up to 0.375 units, about 6 px at 1080p. */
const TAPE_K = 8;
export function tapeOf(parts: StoryParts, s: Screening, widthUnits: number) {
  const tape = new TapeLayout(
    parts.story,
    widthUnits * TAPE_K,
    s.clock.beatRatio,
  );
  return {
    ticks: tape.ticks.map((t) => ({ x: t.x / TAPE_K, w: t.width / TAPE_K })),
    width: tape.width / TAPE_K,
    x: (head: number) => tape.x(head) / TAPE_K,
  };
}

export function clueOf(
  room: ProtoRoom,
  num: number,
  dir: "across" | "down",
): Clue {
  const list =
    dir === "across" ? room.puzzle.acrossClues : room.puzzle.downClues;
  return list.find((c) => c.number === num) as Clue;
}
