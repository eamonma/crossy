// A quiet phone while a TV plays (design/post-game/ENDGAME-SURFACE.md 2.8, "The TV stages, the
// phones glance"). Pure: the follower's view in, whether this phone's page goes quiet out.
import type { FollowerView } from "../follower/follower";

/** Quiet while this phone follows a room that plays on a TV: the page keeps the board, the
 * one-line strip and the bar, and the moments are told big on the TV. Paused, at the end (`end`,
 * the last shared row, where the room's play stays "playing" once it has run out), alone, out or
 * with no TV, the page is the phone's. */
export function quietWhile(end: number, view: FollowerView | null): boolean {
  return (
    view !== null &&
    view.mode === "following" &&
    view.screens > 0 &&
    view.room?.state === "playing" &&
    view.room.row < end
  );
}
