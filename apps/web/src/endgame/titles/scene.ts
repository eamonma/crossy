// Where the titles reveal plays, and how (design/post-game/ENDGAME.md 5.9 "Where it shows";
// ENDGAME-SURFACE.md 2.8 rules 14, 17 and 21). Pure.
//
//   a room with a TV   the TV stages it big; each phone stays quiet, but for its owner's buzz in
//                      the beat and their colour at their name
//   together remotely  each page stages it, on the same clock from the finish
//   solo               staged, the title flipped to land last (sequence.ts), and no buzz
//   afterwards         nothing by itself: a room opened finished plays no reveal (owner ruling
//                      2026-12-19); Play again stages it on demand (`againScene`)
//
// At the finish it is a ceremony: on every screen that saw the finish land, nobody steps out of it
// and nothing behind it can be reached until it is over (`holdsPage`). Play again is a person
// rewatching, so they can step out.
//
// The buzz is a private tap on the named person's own phone in the beat, before anyone else knows.
import { endOf } from "./light";
import { TIMING } from "./sequence";
import type { Position, Sequence } from "./sequence";

export interface SceneInputs {
  /** The party TV, or a member's own page. */
  readonly surface: "tv" | "page";
  /** This screen saw the last square land, now. */
  readonly live: boolean;
  /** A TV is showing the room (the room feed's screens). */
  readonly tvInRoom: boolean;
  readonly solo: boolean;
}

export interface Scene {
  /** A stage draws the reveal; a quiet phone glances while a TV stages it. */
  readonly role: "stage" | "quiet";
  readonly beat: number;
  /** When the first title starts, seconds after the reveal's clock does. */
  readonly first: number;
  readonly buzz: boolean;
  /** Its person may step out of it early: Play again only. The finish's ceremony never. */
  readonly skippable: boolean;
}

/** The scene for this screen, or null when it plays no reveal. Only a finish this screen saw land
 * plays one by itself. */
export function sceneFor(i: SceneInputs): Scene | null {
  if (!i.live) return null;
  const live = { beat: TIMING.beat, first: TIMING.liveFirst, skippable: false };
  if (i.surface === "tv") return { role: "stage", ...live, buzz: false };
  return { role: i.tvInRoom ? "quiet" : "stage", ...live, buzz: !i.solo };
}

/** Whether the reveal holds this page now: the finish's ceremony, until it is over. No step out,
 * no scroll, and the room behind it out of reach. Before the scene is decided (`undefined`), or
 * with no reveal (`null`), nothing is held. */
export function holdsPage(
  scene: Scene | null | undefined,
  done: boolean,
): boolean {
  return scene !== null && scene !== undefined && !scene.skippable && !done;
}

/** A late start leaves this long before the first title. */
const LATE_LEAD = 1.2;

/** The wall clock (ms) this screen's reveal runs from, given the finish it runs from (`startMs`)
 * and now. Every screen that saw the finish together runs from it, so they play together with
 * nothing sent between them (ENDGAME-SURFACE.md 2.8 rule 14). Titles that arrive after their
 * first title was due start a little after they arrive instead, so none is cut. A screen that
 * catches up once the ceremony is over (a late reconnect) never starts it: "missed". */
export function anchorOf(
  seq: Sequence,
  startMs: number,
  nowMs: number,
): number | "missed" {
  const since = (nowMs - startMs) / 1000;
  if (since >= endOf(seq)) return "missed";
  const first = seq.cards[0]!.start;
  return since > first - LATE_LEAD
    ? nowMs - (first - LATE_LEAD) * 1000
    : startMs;
}

/** The wall clock (ms) the ceremony runs from on a page that caught up with the finish rather than
 * heard it land (a reconnect learns it from a snapshot): the server's finish time. Null when the
 * page heard it land, or no finish time can be read: the page's own moment then. */
export function caughtUpAt(
  heardLive: boolean,
  completedAt: string | null,
): number | null {
  if (heardLive || completedAt === null) return null;
  const at = Date.parse(completedAt);
  return Number.isFinite(at) ? at : null;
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
 * same reveal from the top, staged here whatever else is in the room, quicker to the name, with no
 * buzz. Its person may step out of it. */
export function againScene(): Scene {
  return {
    role: "stage",
    beat: TIMING.againBeat,
    first: TIMING.againFirst,
    buzz: false,
    skippable: true,
  };
}
