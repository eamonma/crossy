// The screening: the room's replay on the TV, on the same moonlit board (brand log 2026-12-15, a
// shown word is Lifted: "the screening's grammar: lights down, one subtitle"). The TV always
// follows and never drives. It rests on the finished board until someone in the room presses play;
// then the lights go down and it plays with the room, one subtitle line under the board, naming who
// moved it; when it plays out to the end Front row sees the room out. Pure: which picture, and the mover's words.
import { Copy } from "@crossy/copy/web";
import type { RoomPlayback } from "@crossy/protocol";
import type { Clue, Puzzle } from "../../domain/types";
import type { MoverLine, ShownWord } from "../follower/follower";

export type ScreeningShot = "playing" | "paused" | "end";

export function screeningShot(
  view: { readonly room: RoomPlayback | null; readonly outOfDate: boolean },
  player: { readonly atEnd: boolean },
): ScreeningShot | null {
  // A room started from rows this build tells differently cannot be followed: the TV keeps the
  // finished board rather than play something else.
  if (view.room === null || view.outOfDate) return null;
  // The end is where the replay plays out to. A room paused on its end row has not played there:
  // a word shown in a room nobody pressed, or closed again, rides a paused press on the end row
  // (PROTOCOL.md §9a), and the page stays up around it rather than handing the TV to the finish.
  if (view.room.state === "paused") return "paused";
  return player.atEnd ? "end" : "playing";
}

/** Who moved the room's replay, in the remote's own words. The TV is never the mover. */
export function moverWords(
  line: MoverLine | null,
  nameOf: (userId: string) => string | null,
): string | null {
  if (line === null) return null;
  const name = nameOf(line.userId)?.trim() || Copy.common.someone;
  return Copy.remote.mover.them({ verb: line.verb, name });
}

/** What the TV says around a shown word: its clue, its name, who showed it and the subtitle. */
export interface ShownWordLines {
  readonly clue: Clue;
  /** The word's name, like 17 Across. */
  readonly label: string;
  /** Who showed it: the member who sent it up, never who solved it. */
  readonly by: string;
  /** The clue, the one subtitle line. */
  readonly subtitle: string;
}

/** The lines for a word a member shows on the TV; null for none, or a word the puzzle lacks. */
export function shownWordLines(
  puzzle: Puzzle,
  shown: ShownWord | null,
  nameOf: (userId: string) => string | null,
): ShownWordLines | null {
  if (shown === null) return null;
  const { dir, num } = shown.word;
  const clues = dir === "across" ? puzzle.acrossClues : puzzle.downClues;
  const clue = clues.find((c) => c.number === num);
  if (clue === undefined) return null;
  const name = nameOf(shown.by)?.trim() || Copy.common.someone;
  return {
    clue,
    label: Copy.solve.clueName({ number: num, direction: dir }),
    by: Copy.party.screening.shownBy({ name }),
    subtitle: clue.text ?? "",
  };
}
