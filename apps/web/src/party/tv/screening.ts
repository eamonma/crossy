// The screening: the room's replay on the TV, on the same moonlit board (brand log 2026-12-15, a
// shown word is Lifted: "the screening's grammar: lights down, one subtitle"). The TV always
// follows and never drives. It rests on the finished board until someone in the room presses play;
// then the lights go down and it plays with the room, one subtitle line under the board, naming who
// moved it; at the end Front row sees the room out. Pure: which picture, and the mover's words.
import { Copy } from "@crossy/copy/web";
import type { RoomPlayback } from "@crossy/protocol";
import type { MoverLine } from "../follower/follower";

export type ScreeningShot = "playing" | "paused" | "end";

export function screeningShot(
  view: { readonly room: RoomPlayback | null; readonly outOfDate: boolean },
  player: { readonly atEnd: boolean },
): ScreeningShot | null {
  // A room started from rows this build tells differently cannot be followed: the TV keeps the
  // finished board rather than play something else.
  if (view.room === null || view.outOfDate) return null;
  if (player.atEnd) return "end";
  return view.room.state === "playing" ? "playing" : "paused";
}

/** Who moved the room's replay, in the remote's own words. The TV is never the mover. */
export function moverWords(
  line: MoverLine | null,
  nameOf: (userId: string) => string | null,
): string | null {
  if (line === null) return null;
  const name = nameOf(line.userId)?.trim() || Copy.remote.someone;
  return Copy.remote.mover.them({ verb: line.verb, name });
}
