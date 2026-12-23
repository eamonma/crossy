// Reading crews bodies (PROTOCOL.md section 12d): the answers on a client, the requests on the API. The
// guards are by hand, as in codec.ts, so a port can mirror them without a schema library.
//
// Answers are read forgivingly (section 14). A field nobody knows is dropped, so a letter a wrong
// server sent goes no further (INV-6). A row that does not read is dropped alone, since a newer server
// may send a kind this build has never heard of. An answer that is not the right shape at all is null.
import type { Mask } from "../puzzle";
import { SLOT_COUNT } from "../room-colors";
import { CREW_TOKEN } from "./wire";
import type {
  Crew,
  CrewBrief,
  CrewGames,
  CrewLinkPerson,
  CrewLinkView,
  CrewList,
  CrewMeRequest,
  CrewNotice,
  CrewPage,
  CrewPerson,
  CrewPuzzleFace,
  CrewPuzzleOn,
  CrewPuzzleSolved,
  CrewQuestion,
  CrewSolve,
  EndedInvitation,
  InvitationMark,
  Invitations,
  InvitedPuzzle,
  JoinCrewRequest,
  JoinedInvitation,
  MakeCrewRequest,
  MarkInvitationRequest,
  NameCrewRequest,
  PassedInvitation,
  PuzzleInvitation,
  WaitingInvitation,
} from "./wire";

type Fields = Readonly<Record<string, unknown>>;

/** Thrown inside a read and caught at its edge, so each reader says only what it wants. */
class Unreadable extends Error {}

function attempt<T>(read: () => T): T | null {
  try {
    return read();
  } catch (error) {
    if (error instanceof Unreadable) return null;
    throw error;
  }
}

function fields(value: unknown): Fields {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Fields;
  }
  throw new Unreadable();
}

function check<T>(value: unknown, is: (v: unknown) => v is T): T {
  if (is(value)) return value;
  throw new Unreadable();
}

const isText = (v: unknown): v is string => typeof v === "string";
const isFlag = (v: unknown): v is boolean => typeof v === "boolean";
const isCount = (v: unknown): v is number =>
  Number.isInteger(v) && Number(v) >= 0;
const isSeconds = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= 0;
const isTime = (v: unknown): v is string =>
  isText(v) && !Number.isNaN(Date.parse(v));
const isSlot = (v: unknown): v is number => isCount(v) && v < SLOT_COUNT;
const isTexts = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every(isText);
const orNull =
  <T>(is: (v: unknown) => v is T) =>
  (v: unknown): v is T | null =>
    v === null || is(v);

/** Every row that reads. */
function rows<T>(value: unknown, read: (row: unknown) => T): T[] {
  if (!Array.isArray(value)) throw new Unreadable();
  return value.flatMap((row: unknown) => {
    const one = attempt(() => read(row));
    return one === null ? [] : [one];
  });
}

/** The black squares, and nothing else: any other character is not a mask (INV-6). */
function mask(value: unknown, rowCount: number, cols: number): Mask {
  const lines = check(value, isTexts);
  const fits =
    lines.length === rowCount &&
    lines.every((line) => line.length === cols && /^[#.]*$/.test(line));
  if (!fits) throw new Unreadable();
  return lines;
}

function person(value: unknown): CrewPerson {
  const o = fields(value);
  return {
    userId: check(o.userId, isText),
    name: check(o.name, orNull(isText)),
    avatarUrl: check(o.avatarUrl, orNull(isText)),
    slot: check(o.slot, isSlot),
    joinedAt: check(o.joinedAt, orNull(isTime)),
    asked: check(o.asked, isFlag),
  };
}

function brief(value: unknown): CrewBrief {
  const o = fields(value);
  return {
    crewId: check(o.crewId, isText),
    name: check(o.name, orNull(isText)),
    people: rows(o.people, person),
  };
}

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
  };
}

function solve(o: Fields): CrewSolve {
  return {
    seconds: check(o.seconds, orNull(isSeconds)),
    by: check(o.by, isTexts),
    others: check(o.others, isCount),
  };
}

function puzzleSolved(value: unknown): CrewPuzzleSolved {
  const o = fields(value);
  return {
    ...face(o),
    ...solve(o),
    completedAt: check(o.completedAt, isTime),
    open: check(o.open, isFlag),
  };
}

function crew(value: unknown): Crew {
  const o = fields(value);
  const invitations = fields(o.you).invitations;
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
    you: { invitations },
    on: rows(o.on, puzzleOn),
    lastSolvedAt: check(o.lastSolvedAt, orNull(isTime)),
  };
}

function games(o: Fields): CrewGames {
  return {
    games: rows(o.games, puzzleSolved),
    nextBefore: check(o.nextBefore, orNull(isTime)),
  };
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

/** The `crew` of `POST /crews` and `PATCH /crews/{id}`. */
export function readCrewAnswer(value: unknown): Crew | null {
  return attempt(() => crew(fields(value).crew));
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
          firstName: check(p.firstName, orNull(isText)),
          slot: check(p.slot, isSlot),
        };
      }),
      full: check(o.full, isFlag),
    };
  });
}

/** What every invitation carries, its kind and puzzle included. */
function invitation(o: Fields): PuzzleInvitation | CrewQuestion {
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
  if (o.kind === "crew") return { ...base, kind: o.kind, game: null };
  if (o.kind !== "puzzle") throw new Unreadable();
  const g = fields(o.game);
  const game: InvitedPuzzle = {
    ...face(g),
    here: check(g.here, orNull(isTexts)),
  };
  return { ...base, kind: o.kind, game };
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

/** `POST /invitations/{id}/join`, and `POST /crews/join`, which answers with a crew. */
export function readJoinedInvitation(value: unknown): JoinedInvitation | null {
  return attempt((): JoinedInvitation => {
    const o = fields(value);
    if (isText(o.crewId)) return { crewId: o.crewId };
    const { role } = o;
    if (role !== "host" && role !== "solver" && role !== "spectator") {
      throw new Unreadable();
    }
    return { gameId: check(o.gameId, isText), role };
  });
}

// Requests. A field that is present and wrong is null, which the API answers 400 VALIDATION; whether a
// name is allowed and whether the people were together are the API's to decide.

const optional =
  <T>(is: (v: unknown) => v is T) =>
  (v: unknown): v is T | undefined =>
    v === undefined || is(v);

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
