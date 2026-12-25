// The Slop routes on the core API (PROTOCOL.md section 12e): what each takes and answers. Times are ISO
// 8601 UTC strings.
//
// INV-6: while a puzzle is being made the server knows its letters and its clues, and nobody is told
// one before the game. No type here has a field for either, or for a room's invite code, and
// slop.wire.test.ts keeps a closed list of every field these types may have.
import type { CrewBrief } from "../crews/brief";
import type { Mask } from "../puzzle";

export const SLOP_SIZES = [9, 15] as const;
export type SlopSize = (typeof SLOP_SIZES)[number];

export const SLOP_LEVELS = ["easy", "medium", "hard"] as const;
export type SlopLevel = (typeof SLOP_LEVELS)[number];

/** The secret in a waiting room's link: 128 random bits as base64url. */
export const SLOP_TOKEN = /^[A-Za-z0-9_-]{22}$/;

/** The most patterns `tries` carries, the latest tried. */
export const SLOP_TRIES_MAX = 8;

/** How long after someone last asked for the waiting room they still count as in it. */
export const SLOP_HERE_MS = 10_000;

/** How long the link lets new people in after a try has ended with no puzzle. */
export const SLOP_OPEN_MS = 60 * 60 * 1000;

// The waiting room

export interface SlopPerson {
  readonly userId: string;
  /** Null for an account that has not chosen a name. */
  readonly name: string | null;
  readonly avatarUrl: string | null;
  readonly here: boolean;
  /** The square they picked to start on, row by row from 0. Null for none. */
  readonly start: number | null;
}

/** Where an ask has got to. `ready` is the game made. `stopped`, `failed` and `refused` are the end. */
export type SlopState =
  | "queued"
  | "words"
  | "grid"
  | "clues"
  | "checks"
  | "ready"
  | "stopped"
  | "failed"
  | "refused";

/** A pattern the grid builder tried. */
export interface SlopTry {
  /** Which try it was, from 1. */
  readonly n: number;
  readonly mask: Mask;
}

/** What one reader may know of an ask now. */
export interface SlopAskShown {
  readonly state: SlopState;
  /** Why it failed, and null otherwise. */
  readonly why: "noCrossword" | "unfinished" | null;
  /** How many asks are in the line before this one. */
  readonly ahead: number;
  /** What was typed. Null when this reader may not read it, or may not yet. */
  readonly words: string | null;
  /** The words are kept to the person who asked. */
  readonly wordsPrivate: boolean;
  /** To the person who asked alone: the words name someone, which is why they are kept unless shown. */
  readonly namesSomeone: boolean;
  readonly title: string | null;
  readonly idea: string | null;
  /** What Slop made of words it would not take as they were. */
  readonly turned: string | null;
  readonly tries: readonly SlopTry[];
  /** The pattern of the puzzle, once settled. */
  readonly mask: Mask | null;
  /** How many clues that pattern has. */
  readonly entries: number | null;
}

export interface SlopAsk extends SlopAskShown {
  readonly askId: string;
  readonly size: SlopSize;
  readonly level: SlopLevel;
  readonly askedAt: string;
  /** The middle time of recent puzzles of this size. Null until enough have been made to say. */
  readonly usuallySeconds: number | null;
}

/** `GET /slop/rooms/{id}`, and all that any screen is sent before the game. */
export interface SlopWait {
  readonly waitingRoomId: string;
  readonly link: string;
  /** Who asked. */
  readonly host: string;
  /** In the order they came. */
  readonly people: readonly SlopPerson[];
  /** The latest ask. */
  readonly ask: SlopAsk;
  /** The game the puzzle became. Everyone in `people` when it was made has a seat in it. */
  readonly gameId: string | null;
  /**
   * The waiting room's crew, for a reader in it. Null for a waiting room of no crew, and for anyone
   * else, who is not told there is one.
   */
  readonly crew: CrewBrief | null;
}

/** `POST /slop/rooms`, `POST /slop/rooms/{id}/asks`. */
export interface AskSlopRequest {
  readonly words: string;
  readonly size: SlopSize;
  readonly level: SlopLevel;
  /** True keeps the words. Leaving it out leaves the choice open. */
  readonly wordsPrivate?: true;
  /** Asks the crew when the puzzle is asked for (section 12d, "A puzzle being made"). */
  readonly crewId?: string;
}

/** `PATCH /slop/rooms/{id}/me`. */
export interface SlopStartRequest {
  readonly start: number | null;
}

/** `PATCH /slop/asks/{id}`: one or more of the three. */
export interface SlopAskChange {
  readonly wordsPrivate?: boolean;
  readonly onWall?: boolean;
  readonly inHouse?: boolean;
}

// The link

/** `GET /slop/link/{token}`, to anyone who holds the link, signed out included. No id, no picture. */
export interface SlopLinkView {
  readonly state: "waiting" | "on" | "solved" | "closed" | "neverMade";
  /** Names, whole, null for an account without one. `host` is also null when that account is gone. */
  readonly host: string | null;
  /** Who is waiting, then who has a seat, then who had one when the puzzle was solved. */
  readonly people: readonly (string | null)[];
  readonly title: string | null;
  readonly words: string | null;
  readonly wordsPrivate: boolean;
}

/** `POST /slop/link/{token}/join`. */
export type JoinedSlop =
  { readonly waitingRoomId: string } | { readonly gameId: string };

// The gallery

export interface SlopName {
  readonly userId: string;
  readonly name: string | null;
}

/** A finished board as colours: who was first right in each square, and never what they wrote. */
export interface SlopPainting {
  readonly people: readonly (SlopName & { readonly slot: number })[];
  /** Row by row: an index into `people`, or null for a black square and one nobody was first in. */
  readonly squares: readonly (number | null)[];
}

/** A puzzle on the wall. */
export interface SlopPicture {
  readonly askId: string;
  readonly puzzleId: string;
  readonly title: string;
  readonly mask: Mask;
  readonly size: SlopSize;
  readonly level: SlopLevel;
  readonly madeAt: string;
  /** Null when that account is gone. */
  readonly askedBy: SlopName | null;
  readonly words: string | null;
  readonly wordsPrivate: boolean;
  /** Why it is on this person's wall, the first that fits. */
  readonly from: "you" | "room" | "crew" | "house";
  /** Off the wall for everybody else. Always true but for the person who asked. */
  readonly onWall: boolean;
  /** How many rooms have played it. */
  readonly played: number;
  /** The reader's own room with it, the latest, or null. */
  readonly room: {
    readonly gameId: string;
    /** Null until it is solved, and null for a reader who had no seat when it was. */
    readonly painting: SlopPainting | null;
  } | null;
}

/** `GET /slop/asking`: whether this person can ask now. */
export interface SlopAsking {
  readonly can: boolean;
  /** `running`, `closed`, `dayFull` or `busy`. Null when they can; one an app does not know is a no. */
  readonly why: string | null;
  /** With 0 `left`: the first time they can ask for another. */
  readonly nextAt: string | null;
  /** How many more they can ask for now. Null for an account that is not counted. */
  readonly left: number | null;
}

/** `GET /slop`. */
export interface SlopWall {
  readonly ask: SlopAsking;
  /** The waiting room of the ask they have running, or null. */
  readonly running: string | null;
  /** Newest first, twenty at a time. */
  readonly pictures: readonly SlopPicture[];
  /** Pass it as `before` for the next page. Null on the last. */
  readonly nextBefore: string | null;
}

// Rooms

/** `slop` on `GET /games/{id}`: null for a puzzle Slop did not make. */
export interface GameSlop {
  readonly askId: string;
  readonly level: SlopLevel;
  readonly askedBy: SlopName | null;
  readonly words: string | null;
  readonly wordsPrivate: boolean;
}

// Errors

/** The codes these routes add to section 12's. */
export type SlopErrorCode =
  | "SLOP_NOT_FOUND"
  | "SLOP_LINK_NOT_FOUND"
  | "SLOP_RUNNING"
  | "SLOP_OVER"
  | "SLOP_WORDS"
  | "SLOP_DAY_FULL"
  | "SLOP_BUSY"
  | "SLOP_CLOSED";

/** Each code's HTTP status. */
export const SLOP_ERRORS: Readonly<Record<SlopErrorCode, number>> = {
  SLOP_NOT_FOUND: 404,
  SLOP_LINK_NOT_FOUND: 404,
  SLOP_RUNNING: 409,
  SLOP_OVER: 409,
  SLOP_WORDS: 422,
  SLOP_DAY_FULL: 429,
  SLOP_BUSY: 503,
  SLOP_CLOSED: 503,
};

/** An error's body. The fields after `message` come only with the code they are named under. */
export interface SlopErrorBody {
  readonly error: SlopErrorCode;
  readonly message: string;
  /** `SLOP_RUNNING`: where the ask that is running can be watched. */
  readonly waitingRoomId?: string;
  /** `SLOP_OVER`. */
  readonly how?: SlopOver;
  /** `SLOP_OVER` with `solved`: what `POST /games` takes to play it. */
  readonly puzzleId?: string;
  /** `SLOP_WORDS`. */
  readonly no?: "short" | "long" | "characters";
  /** `SLOP_DAY_FULL`: the first time this person can ask again. */
  readonly nextAt?: string;
}

/** Why there is nothing to join. */
export type SlopOver = "solved" | "closed" | "neverMade";
