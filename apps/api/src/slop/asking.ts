// Asking for a puzzle, trying again and stopping (PROTOCOL.md section 12e). That a person has one ask
// running, and a waiting room one, is held by the database: an ask that loses a race is not written, and
// this looks again to say who won. How many puzzles there may be, and what may be spent on them, is looked
// at and the ask written under one lock for all of Slop, so no two take the last place.
//
// An ask can name a crew, which is asked in the same transaction (section 12d, "A puzzle being made"). Who
// was asked is in no answer: a number would say who is muted.
import type { AskSlopRequest, SlopAsking } from "@crossy/protocol";
import type { AppDeps } from "../context";
import type { Written } from "../crews/push";
import { lockCrew, switchOf } from "../crews/repository";
import { startCounting } from "../crews/rooms";
import { mayStart, whoIsAsked } from "../crews/starting";
import { addWaits, lockWithCrew } from "../crews/wait-rows";
import type { DbTx } from "../db/client";
import type { RateLimitResult } from "../http/rate-limit";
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

type Deps = Pick<AppDeps, "db" | "analytics" | "invitationNotifier">;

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
  /** What it asks for now gets an ending. Written with the ask and told to nobody (INV-6). */
  readonly stagesEnding: boolean;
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
  { making, allowance }: Omit<Allowed, "stagesEnding">,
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

/** Where an ask goes, and for whom. */
type Where =
  | {
      readonly into: null;
      /** The crew that is asked with it, or null for none. */
      readonly crewId: string | null;
      /** Counts one start against the person's hour. */
      readonly spend: () => RateLimitResult;
    }
  /** Another try in a waiting room that is there, whose crew is for good and is not asked again. */
  | { readonly into: string };

const isInCrew = async (
  db: Reader,
  crewId: string,
  userId: string,
): Promise<boolean> => (await switchOf(db, crewId, userId)) !== null;

/** Ask for a puzzle. `words` are in the form they are kept in. */
export async function ask(
  deps: Deps,
  userId: string,
  request: Omit<AskSlopRequest, "crewId">,
  { making, allowance, stagesEnding, ...where }: Allowed & Where,
  now: Date,
): Promise<Asked | Refusal> {
  const { db } = deps;
  const { into } = where;
  // Before anything is said about their allowance, or about what they have running.
  if (
    where.into === null &&
    where.crewId !== null &&
    !(await isInCrew(db, where.crewId, userId))
  )
    return { error: "CREW_NOT_FOUND" };
  for (let turn = 0; turn < TURNS; turn += 1) {
    let crewId = where.into === null ? where.crewId : null;
    if (into !== null) {
      const room = await ownRoom(db, await readRoom(db, byId(into)), userId);
      if ("error" in room) return room;
      if (room.gameId !== null) return { roomId: into, isNew: false };
      crewId = room.crewId;
    }
    const running = await runningAsk(db, userId);
    if (running !== null) {
      // Its maker may have finished with nobody having looked since.
      await settleRoom(deps, running.roomId, now);
      if ((await runningAsk(db, userId))?.askId !== running.askId) continue;
      const there = await readRoom(db, byId(running.roomId));
      return isSame(running, request, now) && there?.crewId === crewId
        ? { roomId: running.roomId, isNew: false }
        : { error: "SLOP_RUNNING", waitingRoomId: running.roomId };
    }
    if (!making || (await isSilent(db, now))) return { error: "SLOP_CLOSED" };

    const asked = await db.transaction((tx) =>
      writeAsk(tx, userId, { ...request, stagesEnding }, allowance, where, now),
    );
    if (asked === null) continue;
    if ("error" in asked) return asked;
    const { askId, roomId } = asked;
    deps.invitationNotifier?.written(asked.asked);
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
  {
    words,
    size,
    level,
    wordsPrivate,
    stagesEnding,
  }: Omit<AskSlopRequest, "crewId"> & Pick<Allowed, "stagesEnding">,
  allowance: Allowance | null,
  where: Where,
  now: Date,
): Promise<
  | {
      readonly askId: string;
      readonly roomId: string;
      /** The invitations it wrote, for their phones. Never in an answer. */
      readonly asked: readonly Written[];
    }
  | Refusal
  | null
> {
  const { into } = where;
  const crewId = where.into === null ? where.crewId : null;
  if (into !== null) {
    const room = await lockWithCrew(tx, byId(into));
    if (room === null || room.gameId !== null || room.closedAt !== null)
      return null;
  }
  if (crewId !== null) {
    await lockCrew(tx, crewId);
    // Again under the lock: they may have been removed since.
    if (!(await isInCrew(tx, crewId, userId)))
      return { error: "CREW_NOT_FOUND" };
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
  // The last thing that can say no, so an ask refused for any other reason spends nothing of the hour.
  if (where.into === null && crewId !== null) {
    const over = await mayStart(tx, crewId, now, where.spend);
    if (over !== null) return over;
  }
  const roomId = into ?? (await addRoom(tx, userId, crewId, now));
  const askId = await addAsk(tx, {
    roomId,
    askedBy: userId,
    words,
    wordsPrivate: wordsPrivate ?? null,
    size,
    level,
    askedAt: now,
    stagesEnding,
  });
  if (askId === null) {
    if (into === null) await removeRoom(tx, roomId);
    return null;
  }
  return {
    askId,
    roomId,
    asked:
      crewId === null ? [] : await askCrew(tx, { crewId, roomId }, userId, now),
  };
}

/** Ask everyone else in the crew to come and wait. The crew is held. */
async function askCrew(
  tx: DbTx,
  { crewId, roomId }: { readonly crewId: string; readonly roomId: string },
  askedBy: string,
  now: Date,
): Promise<readonly Written[]> {
  await startCounting(tx, crewId, askedBy, now);
  const asked = await addWaits(
    tx,
    { crewId, roomId, askedBy },
    await whoIsAsked(tx, crewId, new Set([askedBy]), now),
    now,
  );
  return asked.map((one) => ({ ...one, kind: "wait" }));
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
