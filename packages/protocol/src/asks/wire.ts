// The bodies of the asks routes and the notice a room is told by (PROTOCOL.md section 12h). An ask is a
// person, a clue and a time. INV-6: it carries the clue's own words and no letter, no pattern and no
// room's invite code. There is no field here for any of those.
//
// Whoever asked is told nothing back: `POST /games/{id}/asks` is `204` with no body.
import type { Direction } from "../board";
import type { CrewPuzzleFace } from "../crews/wire";

/** One of a puzzle's clues, as the play log and the endgame name one (section 12). */
export interface ClueRef {
  readonly number: number;
  readonly direction: Direction;
}

/** `POST /games/{id}/asks`. */
export interface AskRequest {
  /** The person asked. */
  readonly userId: string;
  readonly clue: ClueRef;
  /** Whether the clue is filled in on the asker's own live board. An app from before this says nothing. */
  readonly filled?: boolean;
}

/**
 * `POST /games/{id}/asks/visited`, the caller has been on a clue and left it, or left the room; and
 * `POST /games/{id}/asks/dismissed`, they are done with what they were asked about it.
 */
export interface EndAsksRequest {
  readonly clue: ClueRef;
  /** The latest ask about it that their app had. */
  readonly askedAt: string;
}

/** Whoever asked. */
export interface Asker {
  readonly userId: string;
  /** Null for an account that has not chosen a name, which an app reads "Someone". */
  readonly name: string | null;
  readonly avatarUrl: string | null;
  /** The colour the room keeps for them (section 12g). Null for a seat from before rooms kept one. */
  readonly slot: number | null;
}

/** One ask, for the person asked alone. */
export interface ClueAsk {
  readonly clue: ClueRef & {
    /** The clue's words, without its runs. */
    readonly text: string;
  };
  readonly by: Asker;
  /** The last time they asked it. */
  readonly askedAt: string;
  /** The clue was filled in then, so the ask waits until the person has been on the clue. */
  readonly wasFilled: boolean;
}

/** `GET /games/{id}/asks`: what waits for the caller in one room, newest first. */
export interface RoomAsks {
  /** Their own switch for this room. Nobody else is told. */
  readonly muted: boolean;
  readonly asks: readonly ClueAsk[];
}

/** A room somebody is asked in. */
export interface AskedRoom extends CrewPuzzleFace, RoomAsks {
  /** The room's own name. `title` is the puzzle's. */
  readonly name: string | null;
  /** The caller has a seat in it. Without one, `POST /games/{id}/asks/join` is the way in. */
  readonly inRoom: boolean;
}

/** `GET /asks`: everything that waits for the caller, the room asked in last first. */
export interface Asks {
  readonly rooms: readonly AskedRoom[];
}

/** `PATCH /games/{id}/asks`: the caller's own switch for one room. */
export interface MuteAsksRequest {
  readonly notifications: "on" | "muted";
}

/**
 * Somebody asked the person on this connection about a clue (PROTOCOL.md section 6). Sent to that person's
 * own connections and to nobody else's, a screen seat's included. No `seq`, never in a snapshot and never
 * recorded: an app that connects later reads `GET /games/{id}/asks`.
 */
export interface AskedNotice {
  readonly type: "asked";
  /** Whoever asked. */
  readonly by: string;
  readonly clue: ClueRef;
  readonly askedAt: string;
  readonly wasFilled: boolean;
}

/** The codes these routes add to section 12's. */
export type AskErrorCode = "ASK_ENDED" | "CLUE_NOT_FOUND" | "CANNOT_ASK";

/** Each code's HTTP status. */
export const ASK_ERRORS: Readonly<Record<AskErrorCode, number>> = {
  CLUE_NOT_FOUND: 404,
  ASK_ENDED: 409,
  CANNOT_ASK: 422,
};
