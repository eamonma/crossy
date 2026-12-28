// Reading asks bodies (PROTOCOL.md section 12h): the answers on a client, the requests on the API. By hand,
// as in codec.ts. Answers are read forgivingly: a field nobody knows is dropped, so a letter a wrong server
// sent goes no further (INV-6), and a row that does not read is dropped alone.
import {
  attempt,
  check,
  fields,
  isCount,
  isFlag,
  isText,
  isTime,
  mask,
  orNull,
  rows,
} from "../reading";
import type { Fields } from "../reading";
import { isSlot } from "../room-colors";
import type {
  AskRequest,
  AskedRoom,
  Asks,
  ClueAsk,
  ClueRef,
  MuteAsksRequest,
  RoomAsks,
  VisitedAskRequest,
} from "./wire";

const isDirection = (v: unknown): v is ClueRef["direction"] =>
  v === "across" || v === "down";

/** Throws `Unreadable` for anything that names no clue. */
export function clueRef(value: unknown): ClueRef {
  const o = fields(value);
  return {
    number: check(o.number, isCount),
    direction: check(o.direction, isDirection),
  };
}

export const readAskRequest = (value: unknown): AskRequest | null =>
  attempt(() => {
    const o = fields(value);
    return {
      userId: check(o.userId, isText),
      clue: clueRef(o.clue),
      ...(o.filled === undefined ? {} : { filled: check(o.filled, isFlag) }),
    };
  });

export const readVisitedAsk = (value: unknown): VisitedAskRequest | null =>
  attempt(() => {
    const o = fields(value);
    return { clue: clueRef(o.clue), askedAt: check(o.askedAt, isTime) };
  });

export const readMuteAsks = (value: unknown): MuteAsksRequest | null =>
  attempt(() => ({
    notifications: check(
      fields(value).notifications,
      (v): v is MuteAsksRequest["notifications"] => v === "on" || v === "muted",
    ),
  }));

function ask(value: unknown): ClueAsk {
  const o = fields(value);
  const by = fields(o.by);
  return {
    clue: { ...clueRef(o.clue), text: check(fields(o.clue).text, isText) },
    by: {
      userId: check(by.userId, isText),
      name: check(by.name, orNull(isText)),
      avatarUrl: check(by.avatarUrl, orNull(isText)),
      slot: check(by.slot, orNull(isSlot)),
    },
    askedAt: check(o.askedAt, isTime),
    // A server from before a filled clue could be asked about does not say.
    wasFilled: check(o.wasFilled ?? false, isFlag),
  };
}

const inRoom = (o: Fields): RoomAsks => ({
  muted: check(o.muted, isFlag),
  asks: rows(o.asks, ask),
});

export const readRoomAsks = (value: unknown): RoomAsks | null =>
  attempt(() => inRoom(fields(value)));

function room(value: unknown): AskedRoom {
  const o = fields(value);
  const rowCount = check(o.rows, isCount);
  const cols = check(o.cols, isCount);
  return {
    gameId: check(o.gameId, isText),
    name: check(o.name, orNull(isText)),
    title: check(o.title, orNull(isText)),
    rows: rowCount,
    cols,
    mask: mask(o.mask, rowCount, cols),
    inRoom: check(o.inRoom, isFlag),
    ...inRoom(o),
  };
}

export const readAsks = (value: unknown): Asks | null =>
  attempt(() => ({ rooms: rows(fields(value).rooms, room) }));
