// What becomes of an ask once the maker has finished (PROTOCOL.md section 12e, "The turn into a game"). A
// failure is copied, and a puzzle becomes a game with everyone in the waiting room seated: the puzzle in
// the asker's library, the game, its seats and where it is, all in one transaction under the waiting
// room's lock, or none of it. Anyone's screen asking does this, and so does the API by itself every five
// seconds, so a puzzle that everybody walked away from still lands. An ask whose maker left it, with no
// other come to carry on, is ended here too, or whoever asked could never ask again.
//
// INV-6: this is the one place in the module that reads a letter. It goes from the maker's document to
// the library and the game's snapshot, and nothing here returns, logs or reports one.
import { compile, migrate } from "@crossy/studio";
import type { CompiledPuzzle } from "@crossy/studio";
import type { AppDeps } from "../context";
import type { DbTx } from "../db/client";
import { addGameWithHost } from "../games/create";
import { seatJoiner } from "../games/seat";
import { faultForLog } from "../http/fault";
import { addToLibrary, SLOP_AUTHOR } from "../puzzles/library";
import {
  byId,
  documentOf,
  endAsk,
  isFinished,
  isForsaken,
  latestAsk,
  lockRoom,
  nameOf,
  peopleIn,
  roomsToSettle,
  setGame,
} from "./repository";
import type { AskRow, AskWithJob } from "./repository";

type Deps = Pick<AppDeps, "db" | "analytics">;

/** How an ask ended, for the events that say so. */
export interface Ended {
  readonly ask: AskRow;
  readonly how: "landed" | "stopped" | "failed";
  readonly at: Date;
  readonly game?: { readonly gameId: string; readonly puzzleId: string };
}

/** Whether there is an end to write down: the maker's, or ours for an ask it left (`isForsaken`). */
export const isToSettle = (latest: AskWithJob, now: Date): boolean =>
  isFinished(latest) || isForsaken(latest, now);

/** Write down how a waiting room's ask ended, if it has. Its lock is held. */
async function settle(
  tx: DbTx,
  roomId: string,
  now: Date,
): Promise<Ended | null> {
  // One that became a game, or whose account has gone, has no ask still running.
  const latest = await latestAsk(tx, roomId);
  if (!isToSettle(latest, now)) return null;
  const { ask, making, finishedAt } = latest;
  const failed = async (at: Date): Promise<Ended> => {
    await endAsk(tx, ask.askId, "failed", at);
    return { ask, how: "failed", at };
  };
  if (isForsaken(latest, now)) return failed(now);
  if (making!.state === "failed") return failed(finishedAt ?? now);

  const compiled = compiledFrom(await documentOf(tx, ask.askId), ask.askId);
  if (compiled === null) return failed(now);
  const { puzzle, features } = compiled;
  const name = await nameOf(tx, ask.askedBy);
  const added = await addToLibrary(
    tx,
    ask.askedBy,
    {
      puzzle,
      features,
      // The one everybody has been reading.
      title: making!.title ?? compiled.title,
      author: name === null ? SLOP_AUTHOR : `${SLOP_AUTHOR}, for ${name}`,
    },
    { kind: "slop" },
  );
  if (!added.ok) {
    console.error(`Slop: the library refused ${ask.askId}: ${added.code}`);
    return failed(now);
  }
  const { puzzleId } = added;
  const { gameId } = await addGameWithHost(tx, {
    puzzleId,
    puzzleSnapshot: puzzle,
    createdBy: ask.askedBy,
    name: null,
  });
  // In the order they came, one after another, as if each had pressed Join.
  const others = (await peopleIn(tx, roomId)).filter(
    (person) => person.userId !== ask.askedBy,
  );
  for (const [i, person] of others.entries())
    await seatJoiner(tx, gameId, person.userId, person.isAnonymous, i + 1);
  await setGame(tx, roomId, gameId);
  await endAsk(tx, ask.askId, "landed", now, puzzleId);
  return { ask, how: "landed", at: now, game: { gameId, puzzleId } };
}

/**
 * The puzzle in a maker's document, or null for one that is none or that publishing would refuse. A
 * document that does not compile now never will, so the ask fails instead of being tried forever.
 */
function compiledFrom(document: unknown, askId: string): CompiledPuzzle | null {
  try {
    return compile(migrate(document));
  } catch (error) {
    console.error(`Slop: ${askId} did not compile:`, faultForLog(error));
    return null;
  }
}

/** Settle one waiting room, and say so once it is written. */
export async function settleRoom(
  deps: Deps,
  roomId: string,
  now: Date,
): Promise<void> {
  const ended = await deps.db.transaction(async (tx) => {
    const room = await lockRoom(tx, byId(roomId));
    return room === null ? null : settle(tx, roomId, now);
  });
  if (ended !== null) tellEnded(deps, ended);
}

/** Waiting rooms settled in one go. More are left for the next, five seconds on. */
const AT_ONCE = 50;

/** Settle every waiting room with an end to write. How many were; one that fails stops no other. */
export async function landFinished(deps: Deps, now: Date): Promise<number> {
  let settled = 0;
  for (const roomId of await roomsToSettle(deps.db, now, AT_ONCE))
    try {
      await settleRoom(deps, roomId, now);
      settled += 1;
    } catch (error) {
      console.error(`Slop: ${roomId} did not settle:`, faultForLog(error));
    }
  return settled;
}

/** The events of an ask that ended (ANALYTICS.md, "Slop"). Ids, a size, a level, how, how long. */
export function tellEnded(
  { analytics }: Pick<AppDeps, "analytics">,
  { ask, how, at, game }: Ended,
): void {
  const seconds = Math.round((at.getTime() - ask.askedAt.getTime()) / 1000);
  const { askId, askedBy: distinctId, size, level } = ask;
  analytics?.capture({
    distinctId,
    event: "slop_ended",
    properties: { askId, size, level, how, seconds },
  });
  if (game !== undefined)
    analytics?.capture({
      distinctId,
      event: "room_created",
      properties: { roomId: game.gameId, puzzleId: game.puzzleId },
    });
}
