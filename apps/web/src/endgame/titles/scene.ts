// Where the titles reveal plays, and how (design/post-game/ENDGAME.md 5.9 "Where it shows";
// ENDGAME-SURFACE.md 2.8 rules 14 and 17). Pure.
//
//   a room with a TV   the TV stages it big; each phone stays quiet, but for its owner's buzz in
//                      the beat and their colour at their name
//   together remotely  each page stages it, on the same clock from the finish
//   later, alone       the first time a member opens the finished room: the same sequence, a
//                      shorter beat, no buzz; never again on that device
//   solo               staged, the title flipped to land last (sequence.ts), and no buzz
//
// The buzz is a private tap on the named person's own phone in the beat, before anyone else knows.
import { TIMING } from "./sequence";
import type { Position } from "./sequence";

export interface SceneInputs {
  /** The party TV, or a member's own page. */
  readonly surface: "tv" | "page";
  /** This screen saw the last square land, now. */
  readonly live: boolean;
  /** A TV is showing the room (the room feed's screens). */
  readonly tvInRoom: boolean;
  /** This device has played the room's reveal before. */
  readonly seen: boolean;
  readonly solo: boolean;
}

export interface Scene {
  /** A stage draws the reveal; a quiet phone glances while a TV stages it. */
  readonly role: "stage" | "quiet";
  readonly beat: number;
  /** When the first title starts, seconds after the reveal's clock does. */
  readonly first: number;
  readonly buzz: boolean;
}

/** The scene for this screen, or null when it plays no reveal. */
export function sceneFor(i: SceneInputs): Scene | null {
  const live = { beat: TIMING.beat, first: TIMING.liveFirst };
  if (i.surface === "tv")
    return i.live ? { role: "stage", ...live, buzz: false } : null;
  if (i.live)
    return {
      role: i.tvInRoom ? "quiet" : "stage",
      ...live,
      buzz: !i.solo,
    };
  if (i.seen) return null;
  return {
    role: "stage",
    beat: TIMING.laterBeat,
    first: TIMING.laterFirst,
    buzz: false,
  };
}

/** Whether `self`'s phone buzzes now: their own title's beat. The room's moment names nobody. */
export function buzzOf(pos: Position, self: string | null): boolean {
  return (
    self !== null &&
    pos.phase === "card" &&
    pos.step === "beat" &&
    pos.card !== null &&
    pos.card.kind === "reveal" &&
    pos.card.userIds.includes(self)
  );
}

/** Whether a page's own board hides everyone's colours now (ENDGAME.md ruling 50). A quiet phone
 * keeps its finished board plain until its reveal is over, so nothing on it says who before the
 * TV names them. Before the titles decide the scene (`undefined`), a live finish with a TV in the
 * room is plain already; `null` is no reveal. */
export function plainBoard(
  scene: Scene | null | undefined,
  room: { readonly live: boolean; readonly tvInRoom: boolean },
  done: boolean,
): boolean {
  if (done) return false;
  if (scene === undefined) return room.live && room.tvInRoom;
  return scene?.role === "quiet";
}

/** Playing the titles again, asked for on this page (ENDGAME.md 5.9, watching them again): the
 * same reveal from the top, staged here whatever else is in the room, as a later visit stages it,
 * with no buzz. */
export function againScene(solo: boolean): Scene {
  return sceneFor({
    surface: "page",
    live: false,
    tvInRoom: false,
    seen: false,
    solo,
  })!;
}
