// The crews routes on the core API (PROTOCOL.md section 12d): what each takes and answers. Times are
// ISO 8601 UTC strings.
//
// INV-6: a crew's puzzle is seen by people who are not in its room and may still want to solve it. No
// type here has a field for a letter, a clue or a room's invite code, and crews.wire.test.ts keeps a
// closed list of every field these types may have.
import type { Mask } from "../puzzle";
import type { Role } from "../board";
import type { CrewInvitations } from "./quiet";
import type { InvitationEnd } from "./state";
import type { CrewBrief } from "./brief";
import type { FilledPart } from "./filled";
import type { Stone } from "./stones";
import type { CrewLead, CrewPainting, TilePlace } from "./tiles";
import type { GameSlop, SlopLevel, SlopSize } from "../slop/wire";

/** The most chairs a crew has: its people and the questions not yet answered. */
export const CREW_MAX_CHAIRS = 12;

/** The most crews one person is in. */
export const CREW_MAX_EACH = 20;

/** The most invitations `passed` lists, the newest asked. */
export const PASSED_MAX = 20;

/** The secret in a crew's link: 128 random bits as base64url. */
export const CREW_TOKEN = /^[A-Za-z0-9_-]{22}$/;

// People

export type { CrewBrief, CrewPerson } from "./brief";

// Puzzles

/** A puzzle as someone outside its room may see it: its name and its pattern of black squares. */
export interface CrewPuzzleFace {
  readonly gameId: string;
  readonly title: string | null;
  readonly rows: number;
  readonly cols: number;
  readonly mask: Mask;
}

/** A crew's puzzle that is being solved. */
export interface CrewPuzzleOn extends CrewPuzzleFace {
  readonly startedBy: string;
  readonly startedAt: string;
  /** The crew's people who have the room open. Null when the API could not find out. */
  readonly here: readonly string[] | null;
  /** The caller has a seat in the room. */
  readonly inRoom: boolean;
  /** Who asked Slop for it and the words where this reader may read them. Null when Slop did not make it. */
  readonly slop: GameSlop | null;
}

/** How a puzzle was solved, as someone who was not there may know it. */
export interface CrewSolve {
  /** Active seconds, or the wall clock for a room from before they were counted. Null if unknown. */
  readonly seconds: number | null;
  /** Which of the crew's people had a seat when it was solved. */
  readonly by: readonly string[];
  /** How many others had one. They are not named. */
  readonly others: number;
}

/** One of "Puzzles together". */
export interface CrewPuzzleSolved extends CrewPuzzleFace, CrewSolve {
  readonly completedAt: string;
  /** The caller has a seat in the room and can go in. */
  readonly open: boolean;
  /** As on `CrewPuzzleOn`. */
  readonly slop: GameSlop | null;
  /** The caller may take it out of the crew. */
  readonly canRemovePuzzle: boolean;
}

/**
 * A puzzle Slop is making for the crew. INV-6: no title and no pattern, which are the waiting room's
 * for whoever comes in, and never a letter or a clue.
 */
export interface CrewMaking {
  readonly waitingRoomId: string;
  /** A user id. */
  readonly askedBy: string;
  readonly askedAt: string;
  readonly size: SlopSize;
  readonly level: SlopLevel;
  /** Null until Slop has read the words and passed them, and always when they are kept. */
  readonly words: string | null;
  /** The crew's people in the waiting room now. */
  readonly here: readonly string[];
  /** The caller is in the waiting room. */
  readonly inRoom: boolean;
}

// Crews

export interface Crew extends CrewBrief {
  /** Who made it, who may have left since. */
  readonly madeBy: string;
  /** Who can remove people: whoever has been in longest. */
  readonly canRemove: string;
  /** About the caller, and told to nobody else. */
  readonly you: {
    readonly invitations: CrewInvitations;
    /** The people the caller asked who have not answered, and may take back. */
    readonly asked: readonly string[];
  };
  /** Puzzles being solved, newest first. */
  readonly on: readonly CrewPuzzleOn[];
  /** Puzzles being made, newest first. A waiting room with no ask running is not one. */
  readonly making: readonly CrewMaking[];
  readonly lastSolvedAt: string | null;
}

/** `GET /crews`. */
export interface CrewList {
  readonly crews: readonly Crew[];
}

/** `GET /crews/{id}/games`: solved puzzles, newest first, ten at a time. */
export interface CrewGames {
  readonly games: readonly CrewPuzzleSolved[];
  /** Pass it as `before` for the next page. Null on the last. */
  readonly nextBefore: string | null;
}

/** One solved puzzle, laid. INV-6: its painting is numbers for people, and no letter. */
export interface CrewTile extends CrewPuzzleFace, CrewSolve, CrewPainting {
  /** From 1, in the order solved, with none left out: one that joins late or is taken out has those after it counted again.
   * `at` and `stone` never change. */
  readonly number: number;
  readonly at: TilePlace;
  /** Where it lies as a stone of its own size, which is `cols` by `rows`: its top left square.
   * Null from a server that has no stones. */
  readonly stone: TilePlace | null;
  readonly completedAt: string;
  /** The caller has a seat in the room and can go in. */
  readonly open: boolean;
  /** The room's rarest title. Null when it earned none. */
  readonly lead: CrewLead | null;
}

/** A laid puzzle as a stone: a square of a crossword is one unit, and the table's middle is 0, 0. */
export interface CrewStone extends Stone {
  readonly number: number;
  /** Which puzzle it is, since another may come to lie under the same number in the same place. Null from a
   * server that does not say. */
  readonly gameId: string | null;
}

/** `GET /crews/{id}/tiles`: solved puzzles where they lie, the last solved first, fifty at a time. */
export interface CrewTiles {
  readonly tiles: readonly CrewTile[];
  /** Where every tile lies, those of other pages too, in no order. */
  readonly places: readonly TilePlace[];
  /** Every tile as a stone, those of other pages too, in the order of their numbers.
   * Null from a server that has no stones: there is no floor to draw. */
  readonly stones: readonly CrewStone[] | null;
  /** Pass it as `before` for the next page. Null on the last. */
  readonly nextBefore: number | null;
}

/** `GET /crews/{id}`: the crew's page. */
export interface CrewPage extends CrewGames {
  readonly crew: Crew;
  /** The crew's link, whole. A secret: no other answer carries it. */
  readonly link: string;
}

/** `POST /crews`. */
export interface MakeCrewRequest {
  readonly name?: string | null;
  /** The finished room these people were in, needed to ask anyone. */
  readonly fromGameId?: string;
  readonly people?: readonly string[];
}

/** `POST /crews/{id}/people`: ask people from a finished room into a crew that exists. */
export interface AddPeopleRequest {
  readonly fromGameId: string;
  /** May be empty: the room then joins the crew's puzzles and nobody is asked. */
  readonly people: readonly string[];
}

/** `PATCH /crews/{id}`. */
export interface CrewAnswer {
  readonly crew: Crew;
}

/** `POST /crews`, `POST /crews/{id}/people`, `POST /crews/{id}/games/{gameId}/invite`. */
export interface CrewAndPuzzle extends CrewAnswer {
  /**
   * The crew that has the puzzle now, which another press may have made a different one.
   * Null for none, and for one the caller is not in: they are not told that there is one.
   */
  readonly puzzleIn: RoomCrew | null;
}

/** `PATCH /crews/{id}`. Null takes the name off. */
export interface NameCrewRequest {
  readonly name: string | null;
}

/** `PATCH /crews/{id}/me`: the switch, or that home has said something. */
export type CrewMeRequest =
  | { readonly invitations: "on" | "muted" }
  | { readonly seen: CrewNotice["kind"] };

/** `POST /crews/{id}/link`. */
export interface CrewLink {
  readonly link: string;
}

/** `GET /crews/link/{token}`, to anyone who holds the link, signed out included. */
export interface CrewLinkView {
  readonly name: string | null;
  /** The people in it, not those only asked: they have not said they are part of this. */
  readonly people: readonly CrewLinkPerson[];
  /** No chair is free. */
  readonly full: boolean;
}

/** No id and no picture: a picture's address can be made from an email. */
export interface CrewLinkPerson {
  readonly name: string | null;
  /** `name` again, sent for an iPhone build that reads only this. A client reads `name`. */
  readonly firstName?: string | null;
  readonly slot: number;
}

/** `POST /crews/join`. */
export interface JoinCrewRequest {
  readonly token: string;
}

// Invitations

export interface InvitationBase {
  readonly invitationId: string;
  readonly askedAt: string;
  /** Null when that account is gone. `inCrew` is false when they have left. */
  readonly askedBy: {
    readonly userId: string;
    readonly name: string | null;
    readonly inCrew: boolean;
  } | null;
  readonly crew: CrewBrief;
  /**
   * The finished room this follows, for someone who is not in the crew: a question's is where it was
   * asked, and that crew's first puzzle for them carries the same. Null for anyone in the crew.
   */
  readonly fromGameId: string | null;
}

/** A puzzle someone is invited to. */
export interface InvitedPuzzle extends CrewPuzzleFace {
  readonly here: readonly string[] | null;
  /** About how full the board is now. Null where there is too little to say, and once it is over. */
  readonly filled: FilledPart | null;
}

/** An invitation to a puzzle, whichever list it is in. */
export interface PuzzleInvitation extends InvitationBase {
  readonly kind: "puzzle";
  readonly game: InvitedPuzzle;
  readonly wait: null;
}

/** A puzzle being made, as someone invited to its wait may see it. */
export interface InvitedWait {
  readonly waitingRoomId: string;
  readonly size: SlopSize;
  readonly level: SlopLevel;
  /** Null until Slop has read the words and passed them, and always when they are kept. */
  readonly words: string | null;
  /** The crew's people in the waiting room now. */
  readonly here: readonly string[];
}

/** An invitation to a puzzle being made. When it lands the same invitation becomes a `puzzle`. */
export interface WaitInvitation extends InvitationBase {
  readonly kind: "wait";
  readonly game: null;
  readonly wait: InvitedWait;
}

/** The question whether to join a crew. */
export interface CrewQuestion extends InvitationBase {
  readonly kind: "crew";
  readonly game: null;
  readonly wait: null;
}

export type WaitingInvitation = (
  PuzzleInvitation | WaitInvitation | CrewQuestion
) & {
  /** Not yet put aside or seen, on any device. */
  readonly toast: boolean;
};

export type PassedInvitation = (
  PuzzleInvitation | WaitInvitation | CrewQuestion
) & {
  /** When Not now runs out. Null for a puzzle, kept until it is over. */
  readonly keptUntil: string | null;
};

/** Over before they answered. INV-6: it says who solved the puzzle and never opens it. */
export type EndedInvitation =
  | (PuzzleInvitation & { readonly how: "solved"; readonly solve: CrewSolve })
  | (PuzzleInvitation & {
      readonly how: "closed";
      /** The room's host, when they are one of the crew. */
      readonly closedBy: string | null;
    })
  | (CrewQuestion & { readonly how: "crewGone" });

/** Something home says once about a crew, which is not an invitation. */
export type CrewNotice =
  /** Invitations have stopped, since three in a row went by. */
  | { readonly kind: "quiet"; readonly crew: CrewBrief }
  /** They were removed. No people: who is in it is no longer theirs to see. */
  | {
      readonly kind: "removed";
      readonly crew: { readonly crewId: string; readonly name: string | null };
    };

/** `GET /invitations`: one person's own, newest first in each list. */
export interface Invitations {
  readonly waiting: readonly WaitingInvitation[];
  readonly passed: readonly PassedInvitation[];
  readonly ended: readonly EndedInvitation[];
  readonly notices: readonly CrewNotice[];
}

/**
 * `PATCH /invitations/{id}`: `passed` is Not now, `waiting` undoes it, `aside` is the toast's cross or
 * the card seen, `told` is home having said that it is over.
 */
export type InvitationMark = "passed" | "waiting" | "aside" | "told";

export interface MarkInvitationRequest {
  readonly mark: InvitationMark;
}

/** What coming into a room answers. */
export interface JoinedGame {
  readonly gameId: string;
  readonly role: Role;
}

/** What coming into a crew answers. */
export interface JoinedCrew {
  readonly crewId: string;
}

/** What coming into a puzzle still being made answers. */
export interface JoinedWait {
  readonly waitingRoomId: string;
}

/** `POST /invitations/{id}/join`. */
export type JoinedInvitation = JoinedGame | JoinedWait | JoinedCrew;

// Rooms

/** `crew` of `GET /games/{id}`: null for a room of no crew, and for a reader not in it. */
export interface RoomCrew extends CrewBrief {
  /** The reader may take the puzzle out of the crew (`mayRemovePuzzle`). */
  readonly canRemovePuzzle: boolean;
}

/** `crew` on a row of `GET /games`: null for a room of no crew, and for a reader not in it. */
export interface GameCrewName {
  readonly crewId: string;
  readonly name: string | null;
}

// Errors

/** The codes these routes add to section 12's. */
export type CrewErrorCode =
  | "CREW_NOT_FOUND"
  | "CREW_LINK_NOT_FOUND"
  | "INVITATION_NOT_FOUND"
  | "CREW_KEPT"
  | "GAME_ENDED"
  | "INVITATION_ENDED"
  | "CREW_LINK_REPLACED"
  | "NOT_TOGETHER"
  | "CREW_FULL"
  | "CREW_LIMIT";

/** Each code's HTTP status. */
export const CREW_ERRORS: Readonly<Record<CrewErrorCode, number>> = {
  CREW_NOT_FOUND: 404,
  CREW_LINK_NOT_FOUND: 404,
  INVITATION_NOT_FOUND: 404,
  CREW_KEPT: 409,
  GAME_ENDED: 409,
  INVITATION_ENDED: 409,
  CREW_LINK_REPLACED: 410,
  NOT_TOGETHER: 422,
  CREW_FULL: 422,
  CREW_LIMIT: 422,
};

/** An error's body. The fields after `message` come only with the code they are named under. */
export interface CrewErrorBody {
  readonly error: CrewErrorCode;
  readonly message: string;
  /** `CREW_KEPT`: the crew somebody has asked the caller into. */
  readonly crewId?: string;
  /** `INVITATION_ENDED`, and `GAME_ENDED` with `solved` or `closed` alone. */
  readonly how?: InvitationEnd | "withdrawn" | "neverMade";
}
