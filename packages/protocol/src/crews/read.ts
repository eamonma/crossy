// Reading crews bodies (PROTOCOL.md section 12d): the answers on a client, the requests on the API. The
// guards are by hand, as in codec.ts, so a port can mirror them without a schema library.
//
// Answers are read forgivingly (section 14). A field nobody knows is dropped, so a letter a wrong
// server sent goes no further (INV-6). A row that does not read is dropped alone, since a newer server
// may send a kind this build has never heard of. An answer that is not the right shape at all is null.
import {
  attempt,
  check,
  fields,
  isCount,
  isFlag,
  isSeconds,
  isText,
  isTexts,
  isTime,
  mask,
  optional,
  orNull,
  rows,
  Unreadable,
} from "../reading";
import type { Fields } from "../reading";
import { isSlot } from "../room-colors";
import { crewBrief as brief } from "./brief";
import { isFilledPart } from "./filled";
import { isSlopLevel, isSlopSize, readGameSlop } from "../slop/read";
import { CREW_TOKEN } from "./wire";
import type {
  AddPeopleRequest,
  Crew,
  CrewGames,
  CrewLinkPerson,
  CrewLinkView,
  CrewList,
  CrewMaking,
  CrewMeRequest,
  CrewNotice,
  CrewPage,
  CrewPuzzleFace,
  CrewPuzzleOn,
  CrewPuzzleSolved,
  CrewQuestion,
  CrewSolve,
  CrewStone,
  CrewTile,
  CrewTiles,
  EndedInvitation,
  InvitationMark,
  Invitations,
  InvitedPuzzle,
  InvitedWait,
  JoinCrewRequest,
  JoinedInvitation,
  MakeCrewRequest,
  MarkInvitationRequest,
  NameCrewRequest,
  PassedInvitation,
  PuzzleInvitation,
  RoomCrew,
  WaitInvitation,
  WaitingInvitation,
} from "./wire";
import type { GameSlop } from "../slop/wire";
import type { CrewLead, TilePlace } from "./tiles";

function face(o: Fields): CrewPuzzleFace {
  const rowCount = check(o.rows, isCount);
  const cols = check(o.cols, isCount);
  return {
    gameId: check(o.gameId, isText),
    title: check(o.title, orNull(isText)),
    rows: rowCount,
    cols,
    mask: mask(o.mask, rowCount, cols),
  };
}

function puzzleOn(value: unknown): CrewPuzzleOn {
  const o = fields(value);
  return {
    ...face(o),
    startedBy: check(o.startedBy, isText),
    startedAt: check(o.startedAt, isTime),
    here: check(o.here, orNull(isTexts)),
    inRoom: check(o.inRoom, isFlag),
    slop: slopOf(o),
  };
}

/** Who asked Slop for a puzzle, and its words. An older server leaves it out, which reads as null. */
function slopOf(o: Fields): GameSlop | null {
  return o.slop == null ? null : readGameSlop(o.slop);
}

function making(value: unknown): CrewMaking {
  const o = fields(value);
  return {
    waitingRoomId: check(o.waitingRoomId, isText),
    askedBy: check(o.askedBy, isText),
    askedAt: check(o.askedAt, isTime),
    size: check(o.size, isSlopSize),
    level: check(o.level, isSlopLevel),
    words: check(o.words, orNull(isText)),
    here: check(o.here, isTexts),
    inRoom: check(o.inRoom, isFlag),
  };
}

function solve(o: Fields): CrewSolve {
  return {
    seconds: check(o.seconds, orNull(isSeconds)),
    by: check(o.by, isTexts),
    others: check(o.others, isCount),
  };
}

/** A server from before puzzles could be taken out does not say, and has no way to. */
const mayRemove = (o: Fields): boolean =>
  check(o.canRemovePuzzle, optional(isFlag)) ?? false;

function roomCrew(value: unknown): RoomCrew {
  const o = fields(value);
  return { ...brief(o), canRemovePuzzle: mayRemove(o) };
}

function puzzleSolved(value: unknown): CrewPuzzleSolved {
  const o = fields(value);
  return {
    ...face(o),
    ...solve(o),
    completedAt: check(o.completedAt, isTime),
    open: check(o.open, isFlag),
    slop: slopOf(o),
    canRemovePuzzle: mayRemove(o),
  };
}

function crew(value: unknown): Crew {
  const o = fields(value);
  const { invitations, asked } = fields(o.you);
  if (
    invitations !== "on" &&
    invitations !== "muted" &&
    invitations !== "quiet"
  ) {
    throw new Unreadable();
  }
  return {
    ...brief(o),
    madeBy: check(o.madeBy, isText),
    canRemove: check(o.canRemove, isText),
    // A server from before people could be added does not say.
    you: { invitations, asked: check(asked, optional(isTexts)) ?? [] },
    on: rows(o.on, puzzleOn),
    // A server from before puzzles could be made for a crew does not say.
    making: o.making === undefined ? [] : rows(o.making, making),
    lastSolvedAt: check(o.lastSolvedAt, orNull(isTime)),
  };
}

function games(o: Fields): CrewGames {
  return {
    games: rows(o.games, puzzleSolved),
    nextBefore: check(o.nextBefore, orNull(isTime)),
  };
}

function place(value: unknown): TilePlace {
  const o = fields(value);
  return { x: check(o.x, isWhole), y: check(o.y, isWhole) };
}

function stone(value: unknown): CrewStone {
  const o = fields(value);
  return {
    number: check(o.number, isCount),
    // A server from before puzzles were laid by the day does not say.
    gameId: o.gameId == null ? null : check(o.gameId, isText),
    ...place(o),
    cols: check(o.cols, isCount),
    rows: check(o.rows, isCount),
  };
}

const isWhole = (v: unknown): v is number => Number.isSafeInteger(v);

function tile(value: unknown): CrewTile {
  const o = fields(value);
  const shape = face(o);
  const size = shape.rows * shape.cols;
  if (!Array.isArray(o.people)) throw new Unreadable();
  // Not `rows`: a square is an index into these, so none may be dropped from between the others.
  const people = o.people.map((row: unknown) => {
    const p = fields(row);
    return {
      userId: check(p.userId, orNull(isText)),
      slot: check(p.slot, orNull(isSlot)),
    };
  });
  const list = <T>(v: unknown, is: (one: unknown) => one is T): T[] =>
    check(v, (all): all is T[] => Array.isArray(all) && all.every(is));
  const below =
    (n: number) =>
    (v: unknown): v is number =>
      isCount(v) && v < n;
  const leadOf = (l: Fields): CrewLead => ({
    kind: check(l.kind, isText),
    by: list(l.by, below(people.length)),
    cell: check(l.cell, orNull(below(size))),
  });
  const squares = list(o.squares, orNull(below(people.length)));
  if (squares.length !== size) throw new Unreadable();
  return {
    ...shape,
    ...solve(o),
    number: check(o.number, isCount),
    at: place(o.at),
    // A server from before stones does not say.
    stone: o.stone == null ? null : place(o.stone),
    completedAt: check(o.completedAt, isTime),
    open: check(o.open, isFlag),
    people,
    squares,
    order: list(o.order, below(size)),
    lead: o.lead == null ? null : leadOf(fields(o.lead)),
  };
}

/** `GET /crews/{id}/tiles`. */
export function readCrewTiles(value: unknown): CrewTiles | null {
  return attempt(() => {
    const o = fields(value);
    return {
      tiles: rows(o.tiles, tile),
      places: rows(o.places, place),
      stones: o.stones == null ? null : rows(o.stones, stone),
      nextBefore: check(o.nextBefore, orNull(isCount)),
    };
  });
}

/** `GET /crews`. */
export function readCrewList(value: unknown): CrewList | null {
  return attempt(() => ({ crews: rows(fields(value).crews, crew) }));
}

/** `GET /crews/{id}`. */
export function readCrewPage(value: unknown): CrewPage | null {
  return attempt(() => {
    const o = fields(value);
    return { crew: crew(o.crew), link: check(o.link, isText), ...games(o) };
  });
}

/** `GET /crews/{id}/games`. */
export function readCrewGames(value: unknown): CrewGames | null {
  return attempt(() => games(fields(value)));
}

/** The `crew` of `PATCH /crews/{id}`. */
export function readCrewAnswer(value: unknown): Crew | null {
  return attempt(() => crew(fields(value).crew));
}

/** `POST /crews` and `POST /crews/{id}/people`. `puzzleIn` is undefined where the server does not say. */
export function readCrewAndPuzzle(
  value: unknown,
): { readonly crew: Crew; readonly puzzleIn?: RoomCrew | null } | null {
  return attempt(() => {
    const o = fields(value);
    return {
      crew: crew(o.crew),
      ...(o.puzzleIn !== undefined && {
        puzzleIn: o.puzzleIn === null ? null : roomCrew(o.puzzleIn),
      }),
    };
  });
}

/** The `link` of `POST /crews/{id}/link`. */
export function readCrewLink(value: unknown): string | null {
  return attempt(() => check(fields(value).link, isText));
}

/** `GET /crews/link/{token}`. */
export function readCrewLinkView(value: unknown): CrewLinkView | null {
  return attempt(() => {
    const o = fields(value);
    return {
      name: check(o.name, orNull(isText)),
      people: rows(o.people, (row): CrewLinkPerson => {
        const p = fields(row);
        return {
          // A server from before `name` sent only the other, and an app can be newer than its server.
          name: check(
            p.name === undefined ? p.firstName : p.name,
            orNull(isText),
          ),
          slot: check(p.slot, isSlot),
        };
      }),
      full: check(o.full, isFlag),
    };
  });
}

/** What every invitation carries, its kind and puzzle included. */
function invitation(
  o: Fields,
): PuzzleInvitation | WaitInvitation | CrewQuestion {
  const by = o.askedBy === null ? null : fields(o.askedBy);
  const base = {
    invitationId: check(o.invitationId, isText),
    askedAt: check(o.askedAt, isTime),
    askedBy:
      by === null
        ? null
        : {
            userId: check(by.userId, isText),
            name: check(by.name, orNull(isText)),
            inCrew: check(by.inCrew, isFlag),
          },
    crew: brief(o.crew),
    fromGameId: check(o.fromGameId, orNull(isText)),
  };
  if (o.kind === "crew")
    return { ...base, kind: o.kind, game: null, wait: null };
  if (o.kind === "wait") {
    const w = fields(o.wait);
    const wait: InvitedWait = {
      waitingRoomId: check(w.waitingRoomId, isText),
      size: check(w.size, isSlopSize),
      level: check(w.level, isSlopLevel),
      words: check(w.words, orNull(isText)),
      here: check(w.here, isTexts),
    };
    return { ...base, kind: o.kind, game: null, wait };
  }
  if (o.kind !== "puzzle") throw new Unreadable();
  const g = fields(o.game);
  const game: InvitedPuzzle = {
    ...face(g),
    here: check(g.here, orNull(isTexts)),
    // An older server does not say, and a newer one may have a word this build does not know.
    filled: isFilledPart(g.filled) ? g.filled : null,
  };
  return { ...base, kind: o.kind, game, wait: null };
}

function waiting(value: unknown): WaitingInvitation {
  const o = fields(value);
  return { ...invitation(o), toast: check(o.toast, isFlag) };
}

function passed(value: unknown): PassedInvitation {
  const o = fields(value);
  return {
    ...invitation(o),
    keptUntil: check(o.keptUntil, orNull(isTime)),
  };
}

function ended(value: unknown): EndedInvitation {
  const o = fields(value);
  const one = invitation(o);
  // A puzzle that was never made is in no list, so one being made is never over here.
  if (one.kind === "wait") throw new Unreadable();
  if (one.kind === "crew") {
    if (o.how === "crewGone") return { ...one, how: o.how };
  } else if (o.how === "solved") {
    return { ...one, how: o.how, solve: solve(fields(o.solve)) };
  } else if (o.how === "closed") {
    return { ...one, how: o.how, closedBy: check(o.closedBy, orNull(isText)) };
  }
  throw new Unreadable();
}

function notice(value: unknown): CrewNotice {
  const o = fields(value);
  if (o.kind === "quiet") return { kind: o.kind, crew: brief(o.crew) };
  if (o.kind !== "removed") throw new Unreadable();
  const c = fields(o.crew);
  return {
    kind: o.kind,
    crew: {
      crewId: check(c.crewId, isText),
      name: check(c.name, orNull(isText)),
    },
  };
}

/** `GET /invitations`. */
export function readInvitations(value: unknown): Invitations | null {
  return attempt(() => {
    const o = fields(value);
    return {
      waiting: rows(o.waiting, waiting),
      passed: rows(o.passed, passed),
      ended: rows(o.ended, ended),
      notices: rows(o.notices, notice),
    };
  });
}

/**
 * `POST /invitations/{id}/join`, and `POST /crews/join`, which answers with a crew. A puzzle still being
 * made answers with its waiting room.
 */
export function readJoinedInvitation(value: unknown): JoinedInvitation | null {
  return attempt((): JoinedInvitation => {
    const o = fields(value);
    if (isText(o.crewId)) return { crewId: o.crewId };
    if (isText(o.waitingRoomId)) return { waitingRoomId: o.waitingRoomId };
    const { role } = o;
    if (role !== "host" && role !== "solver" && role !== "spectator") {
      throw new Unreadable();
    }
    return { gameId: check(o.gameId, isText), role };
  });
}

// Requests. A field that is present and wrong is null, which the API answers 400 VALIDATION; whether a
// name is allowed and whether the people were together are the API's to decide.

/** `POST /crews`. People can only be asked from a room, so `people` needs `fromGameId`. */
export function readMakeCrew(value: unknown): MakeCrewRequest | null {
  return attempt(() => {
    const o = fields(value);
    const name = check(o.name, optional(orNull(isText)));
    const fromGameId = check(o.fromGameId, optional(isText));
    const people = check(o.people, optional(isTexts));
    if (people !== undefined && people.length > 0 && fromGameId === undefined) {
      throw new Unreadable();
    }
    return {
      ...(name === undefined ? {} : { name }),
      ...(fromGameId === undefined ? {} : { fromGameId }),
      ...(people === undefined ? {} : { people: [...new Set(people)] }),
    };
  });
}

/** `POST /crews/{id}/people`. */
export function readAddPeople(value: unknown): AddPeopleRequest | null {
  return attempt(() => {
    const o = fields(value);
    return {
      fromGameId: check(o.fromGameId, isText),
      people: [...new Set(check(o.people, isTexts))],
    };
  });
}

/** `PATCH /crews/{id}`. `name` has to be there: leaving it out does not take the name off. */
export function readNameCrew(value: unknown): NameCrewRequest | null {
  return attempt(() => ({ name: check(fields(value).name, orNull(isText)) }));
}

/** `PATCH /crews/{id}/me`: exactly one of the two. */
export function readCrewMe(value: unknown): CrewMeRequest | null {
  return attempt((): CrewMeRequest => {
    const { invitations, seen } = fields(value);
    if (seen === undefined && (invitations === "on" || invitations === "muted"))
      return { invitations };
    if (invitations === undefined && (seen === "quiet" || seen === "removed"))
      return { seen };
    throw new Unreadable();
  });
}

/** `POST /crews/join`. A token of the wrong form is read, and names no crew. */
export function readJoinCrew(value: unknown): JoinCrewRequest | null {
  return attempt(() => ({ token: check(fields(value).token, isText) }));
}

/** Whether a string could be a crew link's secret. One that could not never reaches the database. */
export function isCrewToken(value: string): boolean {
  return CREW_TOKEN.test(value);
}

const MARKS: readonly InvitationMark[] = ["passed", "waiting", "aside", "told"];

/** `PATCH /invitations/{id}`. */
export function readMarkInvitation(
  value: unknown,
): MarkInvitationRequest | null {
  return attempt(() => {
    const mark = MARKS.find((m) => m === fields(value).mark);
    if (mark === undefined) throw new Unreadable();
    return { mark };
  });
}
