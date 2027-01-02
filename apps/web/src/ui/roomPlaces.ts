// Who has a place in the room when two things want it. Each feature says one word about itself, and what gives way
// to what is decided here and nowhere else.
import type { VoteStanding } from "./checkVote/useRoomVote";

export interface RoomNow {
  readonly vote: VoteStanding;
  /** A phone's list of clues is up. */
  readonly listOpen: boolean;
  readonly completed: boolean;
  /** The finished room is drawn by its ending, and not by the panel a browser that opted out keeps. */
  readonly endgame: boolean;
  readonly titlesPlaying: boolean;
}

export interface RoomPlaces {
  /** What a desk's band over the board says. A vote has it until its last word is gone, so the two change places
   * once and the board never moves. A phone has room for both. */
  readonly band: "clue" | "vote";
  /** Whether everyone may come up round the board (around/). Not over a vote or the list, nor over the titles of
   * a finished room or anything the panel draws on its board. */
  readonly stepBack: boolean;
}

export function roomPlaces(now: RoomNow): RoomPlaces {
  const voteStands = now.vote !== "none";
  return {
    band: voteStands ? "vote" : "clue",
    stepBack: now.completed
      ? now.endgame && !now.titlesPlaying
      : !now.listOpen && !voteStands,
  };
}
