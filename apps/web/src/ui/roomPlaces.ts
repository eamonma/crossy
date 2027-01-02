// Who has a place in the room when two things want it. Each feature says one word about itself, and what gives way
// to what is decided here and nowhere else.
import type { VoteStanding } from "./checkVote/useRoomVote";

export interface RoomNow {
  /** The connection has been gone for long enough to say so. */
  readonly lost: boolean;
  readonly vote: VoteStanding;
  /** Somebody calls the room, or asked the reader about a clue, and the line about it is whole. */
  readonly called: boolean;
  readonly asked: boolean;
  /** The solve page has its frame. A phone has a strip of its own for a vote. */
  readonly desk: boolean;
  /** A phone's list of clues is up. */
  readonly listOpen: boolean;
  readonly completed: boolean;
  /** The finished room is drawn by its ending, and not by the panel a browser that opted out keeps. */
  readonly endgame: boolean;
  readonly titlesPlaying: boolean;
}

export interface RoomPlaces {
  /** What lies over the reactions, or nothing. None of it ever has the clue's place (design/solve/ASKING.md A27).
   * Without a connection nothing that is pressed there arrives, so that is said before anything. A call is gone
   * soonest and goes next. A vote has its time, until its last word is gone, and an ask waits. */
  readonly overReactions: "connection" | "call" | "vote" | "ask" | null;
  /** Whether everyone may come up round the board (around/). Not over a vote or the list, nor over the titles of
   * a finished room or anything the panel draws on its board. */
  readonly stepBack: boolean;
}

export function roomPlaces(now: RoomNow): RoomPlaces {
  const voteStands = now.vote !== "none";
  return {
    overReactions: now.lost
      ? "connection"
      : now.called
        ? "call"
        : voteStands && now.desk
          ? "vote"
          : now.asked
            ? "ask"
            : null,
    stepBack: now.completed
      ? now.endgame && !now.titlesPlaying
      : !now.listOpen && !voteStands,
  };
}
