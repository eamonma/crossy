// Asking for a puzzle, trying again and stopping (PROTOCOL.md section 12e). That a person has one ask
// running, and a waiting room one, is held by the database: an ask that loses a race is not written, and
// this looks again to say who won.
import type { AskSlopRequest } from "@crossy/protocol";
import type { AppDeps } from "../context";
import type { DbTx } from "../db/client";
import type { Refusal } from "./errors";
import { settleRoom, tellEnded } from "./landing";
import type { Ended } from "./landing";
import {
  addAsk,
  addRoom,
  byId,
  endAsk,
  inLine,
  isIn,
  lastBeat,
  latestAsk,
  lockRoom,
  readRoom,
  removeRoom,
  runningAsk,
} from "./repository";
import type { AskRow, Reader, RoomRow } from "./repository";

type Deps = Pick<AppDeps, "db" | "analytics">;

/** The same ask again within this is the first one pressed twice. */
const PRESSED_TWICE_MS = 60_000;
/** No maker has said that it is running for longer than this: nothing is queued for nobody. */
const SILENT_MS = 60_000;
const LINE_MAX = 10;
/** Each turn round settles or loses to another request, so a second is rare and a fourth is a fault. */
const TURNS = 4;

export interface Asked {
  readonly roomId: string;
  /** False when the answer is where to look, and nothing was asked. */
  readonly isNew: boolean;
}

/** Whether a waiting room is this person's own: theirs, somebody else's that they are in, or no such. */
async function ownRoom(
  db: Reader,
  room: RoomRow | null,
  userId: string,
): Promise<RoomRow | Refusal> {
  if (room === null || !(await isIn(db, room.roomId, userId)))
    return { error: "SLOP_NOT_FOUND" };
  return room.hostId === userId ? room : { error: "FORBIDDEN" };
}

/**
 * Ask for a puzzle, in a new waiting room or, with `into`, in one that is there. `words` are in the form
 * they are kept in. `making` is whether anything new may be made for this person.
 */
export async function ask(
  deps: Deps,
  userId: string,
  request: AskSlopRequest,
  { into, making }: { readonly into: string | null; readonly making: boolean },
  now: Date,
): Promise<Asked | Refusal> {
  const { db } = deps;
  for (let turn = 0; turn < TURNS; turn += 1) {
    if (into !== null) {
      const room = await ownRoom(db, await readRoom(db, byId(into)), userId);
      if ("error" in room) return room;
      if (room.gameId !== null) return { roomId: into, isNew: false };
    }
    const running = await runningAsk(db, userId);
    if (running !== null) {
      // Its maker may have finished with nobody having looked since.
      await settleRoom(deps, running.roomId, now);
      if ((await runningAsk(db, userId))?.askId !== running.askId) continue;
      return isSame(running, request, now)
        ? { roomId: running.roomId, isNew: false }
        : { error: "SLOP_RUNNING", waitingRoomId: running.roomId };
    }
    if (!making || (await isSilent(db, now))) return { error: "SLOP_CLOSED" };
    if ((await inLine(db)) >= LINE_MAX) return { error: "SLOP_BUSY" };

    const asked = await db.transaction((tx) =>
      writeAsk(tx, userId, request, into, now),
    );
    if (asked === null) continue;
    const { askId, roomId } = asked;
    const { size, level } = request;
    deps.analytics?.capture({
      distinctId: userId,
      event: "slop_asked",
      properties: { askId, size, level },
    });
    return { roomId, isNew: true };
  }
  throw new Error("an ask was neither written nor found running");
}

/** Null when something else got in first: a running ask, or a game. */
async function writeAsk(
  tx: DbTx,
  userId: string,
  { words, size, level, wordsPrivate }: AskSlopRequest,
  into: string | null,
  now: Date,
): Promise<{ readonly askId: string; readonly roomId: string } | null> {
  if (into !== null) {
    const room = await lockRoom(tx, byId(into));
    if (room === null || room.gameId !== null || room.closedAt !== null)
      return null;
  }
  const roomId = into ?? (await addRoom(tx, userId, now));
  const askId = await addAsk(tx, {
    roomId,
    askedBy: userId,
    words,
    wordsPrivate: wordsPrivate ?? null,
    size,
    level,
    askedAt: now,
  });
  if (askId !== null) return { askId, roomId };
  if (into === null) await removeRoom(tx, roomId);
  return null;
}

const isSame = (
  running: AskRow,
  { words, size, level }: AskSlopRequest,
  now: Date,
): boolean =>
  running.words === words &&
  running.size === size &&
  running.level === level &&
  now.getTime() - running.askedAt.getTime() <= PRESSED_TWICE_MS;

async function isSilent(db: Reader, now: Date): Promise<boolean> {
  const beat = await lastBeat(db);
  return beat === null || now.getTime() - beat.getTime() > SILENT_MS;
}

/**
 * Stop the ask that is running. What a person did comes before what a machine says, so an ask whose
 * maker has finished is stopped all the same, unless it is a game already. Null when it is done, or there
 * was nothing to stop.
 */
export async function stopAsk(
  deps: Deps,
  roomId: string,
  userId: string,
  now: Date,
): Promise<Refusal | null> {
  const result = await deps.db.transaction(
    async (tx): Promise<Refusal | Ended | null> => {
      const locked = await lockRoom(tx, byId(roomId));
      const room = await ownRoom(tx, locked, userId);
      if ("error" in room) return room;
      const { ask } = await latestAsk(tx, roomId);
      if (ask.endedAt !== null) return null;
      await endAsk(tx, ask.askId, "stopped", now);
      return { ask, how: "stopped", at: now };
    },
  );
  if (result === null || "error" in result) return result;
  tellEnded(deps, result);
  return null;
}
