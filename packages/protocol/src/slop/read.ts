// Reading Slop bodies (PROTOCOL.md section 12e): the answers on a client, the requests on the API.
//
// Answers are read forgivingly (section 14). A field nobody knows is dropped, so a letter a wrong server
// sent goes no further (INV-6); a pattern that is not one is no pattern; and a state this build has
// never heard of reads as the first there is, so an older app waits instead of breaking.
import { crewBrief } from "../crews/brief";
import type { Mask } from "../puzzle";
import {
  attempt,
  check,
  fields,
  isCount,
  isFlag,
  isSeconds,
  isText,
  isTime,
  mask,
  optional,
  orNull,
  rows,
  Unreadable,
} from "../reading";
import type { Fields } from "../reading";
import { SLOT_COUNT } from "../room-colors";
import { SLOP_LEVELS, SLOP_SIZES, SLOP_TOKEN } from "./wire";
import type {
  AskSlopRequest,
  GameSlop,
  JoinedSlop,
  SlopAsk,
  SlopAskChange,
  SlopAsking,
  SlopLevel,
  SlopLinkView,
  SlopName,
  SlopPainting,
  SlopPicture,
  SlopSize,
  SlopStartRequest,
  SlopState,
  SlopWait,
  SlopWall,
} from "./wire";

const oneOf =
  <T>(all: readonly T[]) =>
  (v: unknown): v is T =>
    all.includes(v as T);

const isSize = oneOf<SlopSize>(SLOP_SIZES);
const isLevel = oneOf<SlopLevel>(SLOP_LEVELS);
/** For a reader of another section's answer that names a size or a level (section 12d's `making`). */
export const isSlopSize = isSize;
export const isSlopLevel = isLevel;
const isState = oneOf<SlopState>([
  "queued",
  "words",
  "grid",
  "clues",
  "checks",
  "ready",
  "stopped",
  "failed",
  "refused",
]);
const isFrom = oneOf<SlopPicture["from"]>(["you", "room", "crew", "house"]);
const isLinkState = oneOf<SlopLinkView["state"]>([
  "waiting",
  "on",
  "solved",
  "closed",
  "neverMade",
]);

const pattern = (value: unknown, size: number): Mask | null =>
  value === null ? null : attempt(() => mask(value, size, size));

function ask(value: unknown): SlopAsk {
  const o = fields(value);
  const size = check(o.size, isSize);
  const settled = pattern(o.mask, size);
  return {
    askId: check(o.askId, isText),
    size,
    level: check(o.level, isLevel),
    askedAt: check(o.askedAt, isTime),
    usuallySeconds: check(o.usuallySeconds, orNull(isSeconds)),
    state: isState(o.state) ? o.state : "words",
    why: o.why === "noCrossword" || o.why === "unfinished" ? o.why : null,
    ahead: check(o.ahead, isCount),
    words: check(o.words, orNull(isText)),
    wordsPrivate: check(o.wordsPrivate, isFlag),
    namesSomeone: check(o.namesSomeone, isFlag),
    title: check(o.title, orNull(isText)),
    idea: check(o.idea, orNull(isText)),
    turned: check(o.turned, orNull(isText)),
    tries: rows(o.tries, (row) => {
      const t = fields(row);
      return { n: check(t.n, isCount), mask: mask(t.mask, size, size) };
    }),
    mask: settled,
    entries: settled === null ? null : check(o.entries, orNull(isCount)),
  };
}

/** `GET /slop/rooms/{id}`, and the routes that answer with the waiting room as it now is. */
export function readSlopWait(value: unknown): SlopWait | null {
  return attempt(() => {
    const o = fields(value);
    return {
      waitingRoomId: check(o.waitingRoomId, isText),
      link: check(o.link, isText),
      host: check(o.host, isText),
      people: rows(o.people, (row) => {
        const p = fields(row);
        return {
          userId: check(p.userId, isText),
          name: check(p.name, orNull(isText)),
          avatarUrl: check(p.avatarUrl, orNull(isText)),
          here: check(p.here, isFlag),
          start: check(p.start, orNull(isCount)),
        };
      }),
      ask: ask(o.ask),
      gameId: check(o.gameId, orNull(isText)),
      // An older server leaves it out, and a crew that does not read is no crew: the wait still shows.
      crew: o.crew == null ? null : attempt(() => crewBrief(o.crew)),
    };
  });
}

/** `GET /slop/link/{token}`. */
export function readSlopLink(value: unknown): SlopLinkView | null {
  return attempt(() => {
    const o = fields(value);
    return {
      state: check(o.state, isLinkState),
      host: check(o.host, orNull(isText)),
      people: rows(o.people, (row) => {
        // Boxed, since a null row is one that did not read.
        return { name: check(row, orNull(isText)) };
      }).map(({ name }) => name),
      title: check(o.title, orNull(isText)),
      words: check(o.words, orNull(isText)),
      wordsPrivate: check(o.wordsPrivate, isFlag),
    };
  });
}

/** `POST /slop/link/{token}/join`. */
export function readJoinedSlop(value: unknown): JoinedSlop | null {
  return attempt((): JoinedSlop => {
    const o = fields(value);
    if (isText(o.gameId)) return { gameId: o.gameId };
    return { waitingRoomId: check(o.waitingRoomId, isText) };
  });
}

function named(value: unknown): SlopName {
  const o = fields(value);
  return {
    userId: check(o.userId, isText),
    name: check(o.name, orNull(isText)),
  };
}

const maybeNamed = (value: unknown): SlopName | null =>
  value === null ? null : named(value);

function painting(value: unknown, size: number): SlopPainting {
  const o = fields(value);
  // Whole or not at all: a square's number is a place in this list.
  if (!Array.isArray(o.people) || !Array.isArray(o.squares))
    throw new Unreadable();
  const people = o.people.map((row: unknown) => {
    const slot = check(fields(row).slot, isCount);
    if (slot >= SLOT_COUNT) throw new Unreadable();
    return { ...named(row), slot };
  });
  const isPerson = (v: unknown): v is number => isCount(v) && v < people.length;
  const squares = o.squares.map((v: unknown) => check(v, orNull(isPerson)));
  if (squares.length !== size * size) throw new Unreadable();
  return { people, squares };
}

function wordsOf(o: Fields): Pick<GameSlop, "words" | "wordsPrivate"> {
  return {
    words: check(o.words, orNull(isText)),
    wordsPrivate: check(o.wordsPrivate, isFlag),
  };
}

function picture(value: unknown): SlopPicture {
  const o = fields(value);
  const size = check(o.size, isSize);
  const room = o.room === null ? null : fields(o.room);
  return {
    askId: check(o.askId, isText),
    puzzleId: check(o.puzzleId, isText),
    title: check(o.title, isText),
    mask: mask(o.mask, size, size),
    size,
    level: check(o.level, isLevel),
    madeAt: check(o.madeAt, isTime),
    askedBy: maybeNamed(o.askedBy),
    ...wordsOf(o),
    from: check(o.from, isFrom),
    onWall: check(o.onWall, isFlag),
    played: check(o.played, isCount),
    room:
      room === null
        ? null
        : {
            gameId: check(room.gameId, isText),
            painting:
              room.painting === null
                ? null
                : attempt(() => painting(room.painting, size)),
          },
  };
}

function asking(value: unknown): SlopAsking {
  const o = fields(value);
  return {
    can: check(o.can, isFlag),
    why: check(o.why, orNull(isText)),
    nextAt: check(o.nextAt, orNull(isTime)),
    left: check(o.left, orNull(isCount)),
  };
}

/** `GET /slop/asking`. */
export const readSlopAsking = (value: unknown): SlopAsking | null =>
  attempt(() => asking(value));

/** `GET /slop`. */
export function readSlopWall(value: unknown): SlopWall | null {
  return attempt(() => {
    const o = fields(value);
    return {
      ask: asking(o.ask),
      running: check(o.running, orNull(isText)),
      pictures: rows(o.pictures, picture),
      nextBefore: check(o.nextBefore, orNull(isTime)),
    };
  });
}

/** The `slop` of `GET /games/{id}`. An older server leaves it out, which reads as null. */
export function readGameSlop(value: unknown): GameSlop | null {
  return attempt(() => {
    const o = fields(value);
    return {
      askId: check(o.askId, isText),
      level: check(o.level, isLevel),
      askedBy: maybeNamed(o.askedBy),
      ...wordsOf(o),
    };
  });
}

// Requests. A field that is present and wrong is null, which the API answers 400 VALIDATION. What the
// words may be is `askedWords`, and has an answer of its own.

/** `POST /slop/rooms`, `POST /slop/rooms/{id}/asks`. */
export function readAskSlop(value: unknown): AskSlopRequest | null {
  return attempt(() => {
    const o = fields(value);
    const kept = check(o.wordsPrivate, optional(isFlag));
    const crewId = check(o.crewId, optional(isText));
    return {
      words: check(o.words, isText),
      size: check(o.size, isSize),
      level: check(o.level, isLevel),
      ...(crewId === undefined ? {} : { crewId }),
      // A switch nobody touched is sent as false by some app, some day. That is not a choice to show
      // words that turn out to name someone.
      ...(kept === true ? { wordsPrivate: kept } : {}),
    };
  });
}

/** `PATCH /slop/rooms/{id}/me`. `start` has to be there: null takes the square back. */
export function readSlopStart(value: unknown): SlopStartRequest | null {
  return attempt(() => ({
    start: check(fields(value).start, orNull(isCount)),
  }));
}

/** `PATCH /slop/asks/{id}`. */
export function readSlopAskChange(value: unknown): SlopAskChange | null {
  return attempt(() => {
    const o = fields(value);
    const wordsPrivate = check(o.wordsPrivate, optional(isFlag));
    const onWall = check(o.onWall, optional(isFlag));
    const inHouse = check(o.inHouse, optional(isFlag));
    if ([wordsPrivate, onWall, inHouse].every((v) => v === undefined))
      throw new Unreadable();
    return {
      ...(wordsPrivate === undefined ? {} : { wordsPrivate }),
      ...(onWall === undefined ? {} : { onWall }),
      ...(inHouse === undefined ? {} : { inHouse }),
    };
  });
}

/** Whether a string could be a link's secret. One that could not never reaches the database. */
export function isSlopToken(value: string): boolean {
  return SLOP_TOKEN.test(value);
}
