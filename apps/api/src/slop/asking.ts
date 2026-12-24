// Asking for a puzzle, trying again and stopping (PROTOCOL.md section 12e). That a person has one ask
// running, and a waiting room one, is held by the database: an ask that loses a race is not written, and
// this looks again to say who won. How many puzzles there may be, and what may be spent on them, is looked
// at and the ask written under one lock for all of Slop, so no two take the last place.
import type { AskSlopRequest, SlopAsking } from "@crossy/protocol";
import type { AppDeps } from "../context";
import type { DbTx } from "../db/client";
import { faultForLog } from "../http/fault";
import type { Allowance } from "./allowance";
import type { Refusal } from "./errors";
import { settleRoom, tellEnded } from "./landing";
import type { Ended } from "./landing";
import { standingFrom } from "./limits";
import type { Standing } from "./limits";
import {
  addAsk,
  addRoom,
  byId,
  endAsk,
  isIn,
  lastBeat,
  latestAsk,
  lockAsking,
  lockRoom,
  readRoom,
  removeRoom,
  runningAsk,
  spendingFacts,
} from "./repository";
import type { AskRow, Reader, RoomRow } from "./repository";

type Deps = Pick<AppDeps, "db" | "analytics">;

/** The same ask again within this is the first one pressed twice. */
const PRESSED_TWICE_MS = 60_000;
/** No maker has said that it is running for longer than this: nothing is queued for nobody. */
const SILENT_MS = 60_000;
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

/** What this account may do. */
export interface Allowed {
  /** Anything new may be made. */
  readonly making: boolean;
  /** How many puzzles it may have. Null when nobody counts them. */
  readonly allowance: Allowance | null;
}

/**
 * Whether one more puzzle may be asked for. When what was spent cannot be read, the answer is no: nothing
 * is made that might not be paid for.
 */
async function standingOf(
  db: Reader,
  userId: string,
  {
    open,
    allowance,
  }: { readonly open: boolean; readonly allowance: Allowance | null },
  now: Date,
): Promise<Standing> {
  try {
    const facts = await spendingFacts(
      db,
      userId,
      allowance?.since ?? null,
      now,
    );
    return standingFrom(facts, { open, allowance, now });
  } catch (error) {
    console.error("Slop cannot tell what was spent:", faultForLog(error));
    return { why: "closed", nextAt: null, left: null };
  }
}

/** Whether a person can ask now, for a screen to say before they have typed. It writes nothing of theirs. */
export async function askingFor(
  deps: Deps,
  userId: string,
  { making, allowance }: Allowed,
  now: Date,
): Promise<SlopAsking> {
  const { db } = deps;
  const before = await runningAsk(db, userId);
  if (before !== null) await settleRoom(deps, before.roomId, now);
  const isRunning = before !== null && (await runningAsk(db, userId)) !== null;
  const open = making && !(await isSilent(db, now));
  const { why, nextAt, left } = await standingOf(
    db,
    userId,
    { open, allowance },
    now,
  );
  const no = isRunning ? "running" : why;
  return {
    can: no === null,
    why: no,
    nextAt: nextAt?.toISOString() ?? null,
    left,
  };
}

/**
 * Ask for a puzzle, in a new waiting room or, with `into`, in one that is there. `words` are in the form
 * they are kept in.
 */
export async function ask(
  deps: Deps,
  userId: string,
  request: AskSlopRequest,
  { into, making, allowance }: Allowed & { readonly into: string | null },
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

    const asked = await db.transaction((tx) =>
      writeAsk(tx, userId, request, { into, allowance }, now),
    );
    if (asked === null) continue;
    if ("error" in asked) return asked;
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

/** Null when something else got in first: a running ask, or a game. A refusal is that there is no place. */
async function writeAsk(
  tx: DbTx,
  userId: string,
  { words, size, level, wordsPrivate }: AskSlopRequest,
  {
    into,
    allowance,
  }: { readonly into: string | null; readonly allowance: Allowance | null },
  now: Date,
): Promise<
  { readonly askId: string; readonly roomId: string } | Refusal | null
> {
  if (into !== null) {
    const room = await lockRoom(tx, byId(into));
    if (room === null || room.gameId !== null || room.closedAt !== null)
      return null;
  }
  // From here on nobody else's ask is written until this one is, or is not.
  await lockAsking(tx);
  // Theirs, from another press. It has a place, and counting it here would refuse them for it.
  if ((await runningAsk(tx, userId)) !== null) return null;
  const { why, nextAt } = await standingOf(
    tx,
    userId,
    { open: true, allowance },
    now,
  );
  if (why === "dayFull")
    return { error: "SLOP_DAY_FULL", nextAt: nextAt!.toISOString() };
  if (why !== null)
    return { error: why === "busy" ? "SLOP_BUSY" : "SLOP_CLOSED" };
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
